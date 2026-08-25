import { Injectable } from '@nestjs/common';
import { CreativeVersionStatus, ReleaseOrderStatus } from '@prisma/client';
import { Decimal } from 'decimal.js';
import { PrismaService } from '../../prisma/prisma.service';
import { BookingsService } from '../campaigns/bookings.service';
import type { Principal } from '../../common/principal';
import { releaseOrdersVisibleTo } from '../../common/tenant-scope';
import { CreativeNotLockedError, CreativeNotFoundError } from '../creatives/creatives.errors';

/** Selection shared by every partner-facing read. Note what is absent. */
const PARTNER_RO_FIELDS = {
  id: true,
  reference: true,
  status: true,
  issuedAt: true,
  sentAt: true,
  specialInstructions: true,
  // This partner's own line value. The booking's combined sellingPrice is
  // deliberately never selected — it covers other partners' inventory (I-2).
  partnerLineTotal: true,
  booking: {
    select: {
      reference: true,
      publicationDate: true,
      colour: true,
      adType: { select: { code: true, label: true } },
    },
  },
  creativeVersion: {
    select: { versionNumber: true, fileUrl: true, fileName: true, lockedAt: true },
  },
} as const;

@Injectable()
export class ReleaseOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
  ) {}

  /**
   * Generate Release Orders for a booking (FR-REL-01).
   *
   * One RO per media partner on the booking. A multi-publication booking may
   * span several partners (FR-PRT-02); issuing them a shared RO would put each
   * partner's line items, and the combined total, in front of all of them
   * (I-2, US-MPT-03).
   *
   * Fails loudly if the creative is not Locked (I-9, FR-CRE-03) — publishing
   * artwork the advertiser never approved is the failure this guards against.
   */
  async generate(principal: Principal, bookingId: string, specialInstructions?: string) {
    await this.bookings.findOne(principal, bookingId);

    const request = await this.prisma.creativeRequest.findUnique({
      where: { bookingId },
      select: {
        versions: {
          where: { status: CreativeVersionStatus.LOCKED },
          orderBy: { versionNumber: 'desc' },
          take: 1,
          select: { id: true, versionNumber: true },
        },
      },
    });
    if (!request) throw new CreativeNotFoundError();

    const locked = request.versions[0];
    if (!locked) throw new CreativeNotLockedError(`booking ${bookingId}`);

    // Group the booking's line items by owning partner. Each group becomes one
    // RO carrying only that group's value.
    const items = await this.prisma.bookingItem.findMany({
      where: { bookingId },
      select: {
        lineTotal: true,
        edition: {
          select: {
            publication: {
              select: { mediaPartner: { select: { id: true, partnerName: true } } },
            },
          },
        },
      },
    });

    const byPartner = new Map<string, { name: string; total: Decimal }>();
    for (const item of items) {
      const partner = item.edition.publication.mediaPartner;
      const current = byPartner.get(partner.id) ?? {
        name: partner.partnerName,
        total: new Decimal(0),
      };
      current.total = current.total.plus(new Decimal(item.lineTotal.toFixed(2)));
      byPartner.set(partner.id, current);
    }

    const created = [];
    for (const [mediaPartnerId, { total }] of byPartner) {
      // Idempotent per partner: the unique (booking, partner) index means a
      // repeated call returns the existing RO rather than issuing a duplicate
      // instruction to the same publication.
      const existing = await this.prisma.releaseOrder.findUnique({
        where: { bookingId_mediaPartnerId: { bookingId, mediaPartnerId } },
        select: PARTNER_RO_FIELDS,
      });
      if (existing) {
        created.push(existing);
        continue;
      }

      const count = await this.prisma.releaseOrder.count();
      created.push(
        await this.prisma.releaseOrder.create({
          data: {
            reference: `RO-2026-${String(count + 1).padStart(5, '0')}`,
            bookingId,
            mediaPartnerId,
            creativeVersionId: locked.id,
            status: ReleaseOrderStatus.GENERATED,
            partnerLineTotal: total.toDecimalPlaces(2).toFixed(2),
            specialInstructions,
          },
          select: PARTNER_RO_FIELDS,
        }),
      );
    }

    return { releaseOrders: created, partnerCount: byPartner.size };
  }

  /**
   * The partner's order queue (FR-MPP-01, US-MPT-03).
   *
   * Scoped on release_orders.media_partner_id directly — the tenant key is now
   * a column on this table, so no join is involved and nothing depends on a
   * developer remembering the right traversal (I-1).
   */
  async listForPartner(principal: Principal) {
    const rows = await this.prisma.releaseOrder.findMany({
      where: releaseOrdersVisibleTo(principal),
      orderBy: { issuedAt: 'desc' },
      take: 50,
      select: {
        ...PARTNER_RO_FIELDS,
        mediaPartnerId: true,
      },
    });

    // Each RO carries only its own partner's line items.
    return Promise.all(
      rows.map(async (ro) => ({
        ...ro,
        items: await this.prisma.bookingItem.findMany({
          where: {
            booking: { releaseOrders: { some: { id: ro.id } } },
            edition: { publication: { mediaPartnerId: ro.mediaPartnerId } },
          },
          select: {
            widthCm: true,
            heightCm: true,
            lineTotal: true,
            edition: {
              select: { editionName: true, publication: { select: { name: true } } },
            },
          },
        }),
      })),
    );
  }

  /** Partner accepts an RO and supplies schedule details (FR-MPP-02, US-MPT-01). */
  async accept(
    principal: Principal,
    releaseOrderId: string,
    input: {
      confirmationNumber: string;
      scheduledDate: string;
      pageNumber?: string;
      conditions?: string;
    },
  ) {
    // Scope the RO itself: a partner must not confirm another partner's order.
    const ro = await this.prisma.releaseOrder.findFirst({
      where: { AND: [{ id: releaseOrderId }, releaseOrdersVisibleTo(principal)] },
      select: { id: true, status: true, bookingId: true },
    });
    if (!ro) throw new CreativeNotFoundError();

    return this.prisma.$transaction(async (tx) => {
      await tx.releaseOrder.update({
        where: { id: releaseOrderId },
        data: { status: ReleaseOrderStatus.ACCEPTED },
      });

      const confirmation = await tx.mediaConfirmation.create({
        data: {
          releaseOrderId,
          confirmationNumber: input.confirmationNumber,
          confirmedById: principal.userId,
          conditions: input.conditions,
        },
        select: { id: true, confirmationNumber: true, confirmedAt: true },
      });

      const schedule = await tx.publicationSchedule.create({
        data: {
          releaseOrderId,
          scheduledDate: new Date(input.scheduledDate),
          pageNumber: input.pageNumber,
        },
        select: { id: true, scheduledDate: true, pageNumber: true },
      });

      return { confirmation, schedule };
    });
  }
}
