import { Injectable } from '@nestjs/common';
import { BookingStatus, Prisma } from '@prisma/client';
import { Decimal } from 'decimal.js';
import { PrismaService } from '../../prisma/prisma.service';
import { PricingService } from '../pricing/pricing.service';
import { InventoryService } from '../inventory/inventory.service';
import { consumedCcm } from '../inventory/column-centimetres';
import type { Principal } from '../../common/principal';
import { bookingsVisibleTo } from '../../common/tenant-scope';
import {
  serializeBooking,
  type BookingDto,
  type BookingWithMarginDto,
} from '../../common/serialization/booking.serializer';
import { BookingAccessDeniedError } from './bookings.errors';
import type { CreateBookingDto } from './dto/create-booking.dto';

const PAGE_SIZE = 25;

/** An empty scope object means "no restriction" — i.e. portal staff. */
function isPortalStaffScope(scope: Prisma.CampaignBookingWhereInput): boolean {
  return Object.keys(scope).length === 0;
}

const BOOKING_FIELDS = {
  id: true,
  reference: true,
  status: true,
  mediaType: true,
  colour: true,
  publicationDate: true,
  basePrice: true,
  premium: true,
  discount: true,
  creativeFee: true,
  serviceFee: true,
  tax: true,
  sellingPrice: true,
  partnerCost: true,
  portalMargin: true,
} satisfies Prisma.CampaignBookingSelect;

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly inventory: InventoryService,
  ) {}

  /**
   * List bookings the caller may see.
   *
   * The scope comes from the principal's token, and is ANDed into the query
   * rather than applied after the fact — a post-filter would still have loaded
   * another partner's rows into memory (I-1).
   */
  async list(
    principal: Principal,
    cursor?: string,
  ): Promise<{ items: (BookingDto | BookingWithMarginDto)[]; nextCursor: string | null }> {
    const rows = await this.prisma.campaignBooking.findMany({
      where: bookingsVisibleTo(principal),
      take: PAGE_SIZE + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: { id: 'asc' },
      select: BOOKING_FIELDS,
    });
    const page = rows.slice(0, PAGE_SIZE);
    return {
      items: page.map((r) => serializeBooking(r, principal.role)),
      nextCursor: rows.length > PAGE_SIZE ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  /**
   * Fetch one booking, scoped.
   *
   * Ownership is part of the WHERE clause, so a booking belonging to another
   * partner simply does not match — it is never loaded and then rejected.
   */
  async findOne(
    principal: Principal,
    bookingId: string,
  ): Promise<BookingDto | BookingWithMarginDto> {
    const row = await this.prisma.campaignBooking.findFirst({
      where: { AND: [{ id: bookingId }, bookingsVisibleTo(principal)] },
      select: BOOKING_FIELDS,
    });
    if (!row) throw new BookingAccessDeniedError(bookingId);
    return serializeBooking(row, principal.role);
  }

  /**
   * Create a booking from priced line items.
   *
   * Pricing runs through the same engine the live quote used, so the persisted
   * figures and the quoted figures cannot drift (AGENTS.md §3.6). partner_cost
   * is computed here from the procurement rate and never leaves this service.
   */
  async create(
    principal: Principal,
    dto: CreateBookingDto,
  ): Promise<BookingDto | BookingWithMarginDto> {
    const campaign = await this.prisma.campaign.findFirst({
      where: {
        id: dto.campaignId,
        ...(bookingsVisibleTo(principal).campaign ?? {}),
      },
      select: { id: true, reference: true },
    });
    if (!campaign) throw new BookingAccessDeniedError(dto.campaignId);

    const publicationDate = new Date(dto.publicationDate);

    // Cut-off (FR-PRT-06) and blocked dates (FR-PRT-05) first: no point pricing
    // a booking that can never run.
    for (const line of dto.lines) {
      await this.inventory.assertDateBookable(line.editionId, publicationDate);
    }

    // Then space. Checking here (rather than only at submit) means the
    // advertiser hears "that page is full" before they configure creative and
    // pay, not after.
    await this.inventory.assertAvailable(
      dto.lines.map((l) => ({
        editionId: l.editionId,
        widthCm: l.widthCm,
        heightCm: l.heightCm,
        position: l.position ?? 'ANY_PAGE',
      })),
      publicationDate,
    );

    const breakdown = await this.pricing.calculate(
      {
        lines: dto.lines,
        colour: dto.colour,
        publicationDate: dto.publicationDate,
        creativeFee: dto.creativeFee,
      },
      'INR',
    );

    const adType = await this.prisma.adType.findUniqueOrThrow({
      where: { code: dto.adType },
      select: { id: true },
    });

    // Procurement rates are read here to compute partner_cost. They are
    // deliberately not part of the pricing engine's input — the engine only
    // ever sees advertiser-facing figures (I-2).
    const rateCards = await this.prisma.rateCard.findMany({
      where: { id: { in: breakdown.lineItems.map((li) => li.rateCardId) } },
      select: { id: true, procurementRate: true },
    });
    const procurementById = new Map(rateCards.map((rc) => [rc.id, rc.procurementRate]));

    let partnerCost = new Decimal(0);
    for (const li of breakdown.lineItems) {
      const rate = procurementById.get(li.rateCardId);
      if (!rate) continue;
      const areaSqCm = new Decimal(li.quantity.split(' ')[0] ?? '0');
      partnerCost = partnerCost.plus(new Decimal(rate.toFixed(2)).times(areaSqCm));
    }
    partnerCost = partnerCost.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const sellingPrice = new Decimal(breakdown.total);
    const tax = new Decimal(breakdown.tax);
    const portalMargin = sellingPrice.minus(partnerCost).minus(tax).toDecimalPlaces(2);

    const sequence = await this.prisma.campaignBooking.count({ where: { campaignId: campaign.id } });
    const reference = `PRINT-${String(sequence + 1).padStart(3, '0')}-${campaign.reference.slice(-6)}`;

    // Booking, its items and the opening status-history row commit together:
    // a booking that exists without its history would violate I-5 on read.
    const created = await this.prisma.$transaction(async (tx) => {
      const booking = await tx.campaignBooking.create({
        data: {
          reference,
          campaignId: campaign.id,
          mediaType: 'PRINT',
          adTypeId: adType.id,
          status: BookingStatus.DRAFT,
          colour: dto.colour,
          publicationDate,
          basePrice: breakdown.baseAmount,
          premium: breakdown.premiumTotal,
          discount: breakdown.discount,
          creativeFee: breakdown.creativeFee,
          serviceFee: breakdown.serviceFee,
          tax: breakdown.tax,
          sellingPrice: breakdown.total,
          partnerCost: partnerCost.toFixed(2),
          portalMargin: portalMargin.toFixed(2),
        },
        select: BOOKING_FIELDS,
      });

      for (const [i, li] of breakdown.lineItems.entries()) {
        const line = dto.lines[i]!;
        const premiumSum = li.premiums.reduce(
          (acc, p) => acc.plus(new Decimal(p.amount)),
          new Decimal(0),
        );
        const areaSqCm = new Decimal(li.quantity.split(' ')[0] ?? '0');
        const procurement = procurementById.get(li.rateCardId);
        const profile = await tx.pageProfile.findUnique({
          where: { editionId: li.outletId },
        });
        // Space consumed is column-centimetres, not raw area: a partial column
        // is unsellable, so the advertiser pays for the whole column.
        const ccm = profile
          ? consumedCcm(line.widthCm, line.heightCm, {
              columnsPerPage: profile.columnsPerPage,
              columnWidthCm: profile.columnWidthCm.toFixed(2),
              pageHeightCm: profile.pageHeightCm.toFixed(2),
            }).toFixed(2)
          : '0';

        await tx.bookingItem.create({
          data: {
            bookingId: booking.id,
            editionId: li.outletId,
            rateCardId: li.rateCardId,
            widthCm: line.widthCm,
            heightCm: line.heightCm,
            position: line.position ?? 'ANY_PAGE',
            consumedCcm: ccm,
            quantity: areaSqCm.toFixed(4),
            baseAmount: li.baseAmount,
            premium: premiumSum.toFixed(2),
            discount: li.discount,
            lineTotal: li.lineTotal,
            partnerCost: procurement
              ? new Decimal(procurement.toFixed(2)).times(areaSqCm).toFixed(2)
              : '0.00',
          },
        });
      }

      await tx.statusHistory.create({
        data: {
          bookingId: booking.id,
          previousStatus: null,
          newStatus: BookingStatus.DRAFT,
          changedById: principal.userId,
          remarks: 'Booking created',
        },
      });

      return booking;
    });

    return serializeBooking(created, principal.role);
  }

  /** Campaigns the caller may see, scoped to their organization (FR-CAM-01). */
  async listCampaigns(principal: Principal) {
    const scope = bookingsVisibleTo(principal);
    const items = await this.prisma.campaign.findMany({
      where: scope.campaign ?? (isPortalStaffScope(scope) ? {} : { id: { in: [] } }),
      orderBy: { startDate: 'desc' },
      take: 25,
      select: {
        id: true,
        reference: true,
        name: true,
        startDate: true,
        endDate: true,
        totalValue: true,
      },
    });
    return { items };
  }

  /** Status history for a booking the caller may see. */
  async history(principal: Principal, bookingId: string) {
    // Re-scope rather than trusting the caller's claim to this booking.
    await this.findOne(principal, bookingId);
    return this.prisma.statusHistory.findMany({
      where: { bookingId },
      orderBy: { changedAt: 'asc' },
      select: {
        previousStatus: true,
        newStatus: true,
        changedAt: true,
        remarks: true,
        changedBy: { select: { fullName: true, role: true } },
      },
    });
  }
}
