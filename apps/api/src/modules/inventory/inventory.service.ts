import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Decimal } from 'decimal.js';
import { PrismaService } from '../../prisma/prisma.service';
import {
  capacityForPosition,
  checkFit,
  consumedCcm,
  exceedsPage,
  type PageGeometry,
} from './column-centimetres';
import {
  AdExceedsPageError,
  ConcurrentBookingError,
  DateBlockedError,
  NoPageProfileError,
  PageFullError,
  SubmissionCutoffPassedError,
} from './inventory.errors';

/**
 * India has no daylight saving, so a fixed offset is correct for the launch
 * market. A different market needs a real timezone library rather than this.
 */
const IST_OFFSET_MINUTES = 5 * 60 + 30;
const MS_PER_DAY = 86_400_000;


export interface AvailabilityLine {
  readonly editionId: string;
  readonly widthCm: string;
  readonly heightCm: string;
  readonly position: string;
}

export interface AvailabilityResult {
  readonly editionId: string;
  readonly position: string;
  readonly requiredCcm: string;
  readonly remainingCcm: string;
  readonly fits: boolean;
}

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  private async geometryFor(editionId: string): Promise<PageGeometry> {
    const profile = await this.prisma.pageProfile.findUnique({ where: { editionId } });
    if (!profile) throw new NoPageProfileError(editionId);
    return {
      columnsPerPage: profile.columnsPerPage,
      columnWidthCm: profile.columnWidthCm.toFixed(2),
      pageHeightCm: profile.pageHeightCm.toFixed(2),
    };
  }

  private capacityFor(position: string, geometry: PageGeometry): Decimal {
    return capacityForPosition(position, geometry);
  }

  /**
   * Reject dates that can never carry an ad (FR-PRT-05) and dates whose
   * submission cut-off has passed (FR-PRT-06).
   *
   * `now` is injected rather than read from the clock so the boundary is
   * testable (AGENTS.md §5.2).
   */
  async assertDateBookable(
    editionId: string,
    publicationDate: Date,
    now: Date = new Date(),
  ): Promise<void> {
    const verdict = await this.dateVerdict(editionId, publicationDate, now);
    if (verdict.ok) return;

    if (verdict.kind === 'blocked') {
      throw new DateBlockedError(publicationDate.toISOString().slice(0, 10), verdict.reason);
    }
    throw new SubmissionCutoffPassedError(
      verdict.deadline,
      await this.nextBookableDate(editionId, publicationDate, now),
    );
  }

  /**
   * Non-throwing form.
   *
   * Deliberately separate from assertDateBookable: the thrown error has to name
   * the next bookable date, and if that search used the throwing form it would
   * recurse without end on any date already in the past.
   */
  private async dateVerdict(
    editionId: string,
    publicationDate: Date,
    now: Date,
  ): Promise<
    | { ok: true }
    | { ok: false; kind: 'blocked'; reason: string }
    | { ok: false; kind: 'cutoff'; deadline: string }
  > {
    const blocked = await this.prisma.holiday.findFirst({
      where: { date: publicationDate, isBlocked: true },
      select: { name: true },
    });
    if (blocked) return { ok: false, kind: 'blocked', reason: blocked.name };

    const edition = await this.prisma.publicationEdition.findUniqueOrThrow({
      where: { id: editionId },
      select: { submissionCutoff: true, submissionLeadDays: true },
    });

    const deadline = this.cutoffInstant(
      publicationDate,
      edition.submissionCutoff,
      edition.submissionLeadDays,
    );
    if (now.getTime() > deadline.getTime()) {
      return { ok: false, kind: 'cutoff', deadline: deadline.toISOString() };
    }
    return { ok: true };
  }

  /** The instant the cut-off falls, interpreting HH:MM in the local timezone. */
  private cutoffInstant(publicationDate: Date, cutoff: string, leadDays: number): Date {
    const [hours = 17, minutes = 0] = cutoff.split(':').map(Number);
    // publicationDate is a DATE column, so it arrives at UTC midnight.
    const deadlineDayUtcMidnight = publicationDate.getTime() - leadDays * MS_PER_DAY;
    // Local wall-clock HH:MM converted back to the UTC instant it represents.
    return new Date(
      deadlineDayUtcMidnight + (hours * 60 + minutes - IST_OFFSET_MINUTES) * 60_000,
    );
  }

  /** First later date that is neither blocked nor past its cut-off. */
  private async nextBookableDate(editionId: string, from: Date, now: Date): Promise<string> {
    // Search forward from today when the requested date is already in the past:
    // walking forward from a 2020 date would spend the whole window on dates
    // that are equally unbookable.
    const start = from.getTime() > now.getTime() ? from : now;

    for (let offset = 1; offset <= 60; offset++) {
      const candidate = new Date(start.getTime() + offset * MS_PER_DAY);
      const verdict = await this.dateVerdict(editionId, candidate, now);
      if (verdict.ok) return candidate.toISOString().slice(0, 10);
    }
    return 'none within the next 60 days';
  }

  /**
   * Read-only availability, for quoting and for the calendar.
   *
   * Deliberately does not reserve: an advertiser should see whether space
   * exists before committing, and a read must not consume inventory.
   */
  async check(
    lines: readonly AvailabilityLine[],
    publicationDate: Date,
  ): Promise<AvailabilityResult[]> {
    const results: AvailabilityResult[] = [];
    for (const line of lines) {
      const geometry = await this.geometryFor(line.editionId);

      const impossible = exceedsPage(line.widthCm, line.heightCm, geometry);
      if (impossible) throw new AdExceedsPageError(impossible);

      const required = consumedCcm(line.widthCm, line.heightCm, geometry);
      const capacity = this.capacityFor(line.position, geometry);

      const row = await this.prisma.pageInventory.findUnique({
        where: {
          editionId_publicationDate_positionCode: {
            editionId: line.editionId,
            publicationDate,
            positionCode: line.position,
          },
        },
        select: { bookedCcm: true, capacityCcm: true },
      });

      const booked = row ? new Decimal(row.bookedCcm.toFixed(2)) : new Decimal(0);
      const effectiveCapacity = row ? new Decimal(row.capacityCcm.toFixed(2)) : capacity;
      const fit = checkFit(required, effectiveCapacity, booked);

      results.push({
        editionId: line.editionId,
        position: line.position,
        requiredCcm: fit.requiredCcm,
        remainingCcm: fit.remainingCcm,
        fits: fit.fits,
      });
    }
    return results;
  }

  /** Throws on the first line that does not fit. */
  async assertAvailable(
    lines: readonly AvailabilityLine[],
    publicationDate: Date,
  ): Promise<void> {
    const results = await this.check(lines, publicationDate);
    const blocked = results.find((r) => !r.fits);
    if (blocked) {
      throw new PageFullError(
        blocked.position,
        publicationDate.toISOString().slice(0, 10),
        blocked.requiredCcm,
        blocked.remainingCcm,
      );
    }
  }

  /**
   * Consume space, atomically.
   *
   * The UPDATE is guarded on the value we read, so two transactions racing for
   * the last slot cannot both succeed — the loser matches zero rows and gets a
   * retryable error instead of overselling. The CHECK constraint on the table
   * is the backstop if this logic is ever bypassed.
   *
   * Takes the caller's transaction so the reservation commits with the status
   * change that justified it (I-5, I-6).
   */
  async reserve(
    tx: Prisma.TransactionClient,
    bookingId: string,
    publicationDate: Date,
  ): Promise<void> {
    const items = await tx.bookingItem.findMany({
      where: { bookingId },
      select: { editionId: true, position: true, consumedCcm: true },
    });

    for (const item of items) {
      const required = new Decimal(item.consumedCcm.toFixed(2));
      if (required.lessThanOrEqualTo(0)) continue;

      const profile = await tx.pageProfile.findUnique({
        where: { editionId: item.editionId },
      });
      if (!profile) throw new NoPageProfileError(item.editionId);

      const geometry: PageGeometry = {
        columnsPerPage: profile.columnsPerPage,
        columnWidthCm: profile.columnWidthCm.toFixed(2),
        pageHeightCm: profile.pageHeightCm.toFixed(2),
      };
      const capacity = this.capacityFor(item.position, geometry);

      // Create the row lazily; concurrent creates collide on the unique index,
      // which we treat as "someone else got there first" and retry the update.
      await tx.pageInventory.upsert({
        where: {
          editionId_publicationDate_positionCode: {
            editionId: item.editionId,
            publicationDate,
            positionCode: item.position,
          },
        },
        create: {
          editionId: item.editionId,
          publicationDate,
          positionCode: item.position,
          capacityCcm: capacity.toFixed(2),
          bookedCcm: '0',
        },
        update: {},
      });

      const current = await tx.pageInventory.findUniqueOrThrow({
        where: {
          editionId_publicationDate_positionCode: {
            editionId: item.editionId,
            publicationDate,
            positionCode: item.position,
          },
        },
        select: { id: true, bookedCcm: true, capacityCcm: true },
      });

      const booked = new Decimal(current.bookedCcm.toFixed(2));
      const cap = new Decimal(current.capacityCcm.toFixed(2));
      const next = booked.plus(required);

      if (next.greaterThan(cap)) {
        throw new PageFullError(
          item.position,
          publicationDate.toISOString().slice(0, 10),
          required.toFixed(2),
          cap.minus(booked).toFixed(2),
        );
      }

      // Compare-and-swap on the value we just read.
      const updated = await tx.pageInventory.updateMany({
        where: { id: current.id, bookedCcm: current.bookedCcm },
        data: { bookedCcm: next.toFixed(2) },
      });
      if (updated.count !== 1) throw new ConcurrentBookingError();
    }
  }

  /** Standard size presets (FR-PRT-03). */
  async listSizes() {
    const rows = await this.prisma.adSize.findMany({
      where: { isActive: true },
      orderBy: [{ isFullPage: 'asc' }, { widthCm: 'asc' }],
      select: {
        code: true,
        label: true,
        widthCm: true,
        heightCm: true,
        isFullPage: true,
      },
    });
    return rows.map((r) => ({
      code: r.code,
      label: r.label,
      widthCm: r.widthCm.toFixed(2),
      heightCm: r.heightCm.toFixed(2),
      isFullPage: r.isFullPage,
    }));
  }

  /** Give space back on cancellation. Floors at zero rather than going negative. */
  async release(
    tx: Prisma.TransactionClient,
    bookingId: string,
    publicationDate: Date,
  ): Promise<void> {
    const items = await tx.bookingItem.findMany({
      where: { bookingId },
      select: { editionId: true, position: true, consumedCcm: true },
    });

    for (const item of items) {
      const amount = new Decimal(item.consumedCcm.toFixed(2));
      if (amount.lessThanOrEqualTo(0)) continue;

      const row = await tx.pageInventory.findUnique({
        where: {
          editionId_publicationDate_positionCode: {
            editionId: item.editionId,
            publicationDate,
            positionCode: item.position,
          },
        },
        select: { id: true, bookedCcm: true },
      });
      if (!row) continue;

      const next = Decimal.max(new Decimal(row.bookedCcm.toFixed(2)).minus(amount), new Decimal(0));
      await tx.pageInventory.update({
        where: { id: row.id },
        data: { bookedCcm: next.toFixed(2) },
      });
    }
  }
}
