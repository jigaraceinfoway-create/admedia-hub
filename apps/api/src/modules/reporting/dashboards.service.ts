import { Injectable } from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { PrismaService } from '../../prisma/prisma.service';
import type { Principal } from '../../common/principal';
import { canSeeMargin } from '../../common/principal';
import { bookingsVisibleTo, invoicesVisibleTo } from '../../common/tenant-scope';

@Injectable()
export class DashboardsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Advertiser dashboard (FR-ADV-04) — scoped to the caller's organization. */
  async advertiser(principal: Principal) {
    const where = bookingsVisibleTo(principal);
    const [byStatus, totals] = await Promise.all([
      this.prisma.campaignBooking.groupBy({ by: ['status'], where, _count: { _all: true } }),
      this.prisma.campaignBooking.aggregate({ where, _sum: { sellingPrice: true } }),
    ]);
    return {
      byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])),
      totalBookings: byStatus.reduce((a, r) => a + r._count._all, 0),
      totalSpend: (totals._sum.sellingPrice ?? new Decimal(0)).toFixed(2),
    };
  }

  /**
   * Owner dashboard (FR-RPT-03, US-OWN-01).
   *
   * Portal revenue and partner payable are margin-derived, so they are withheld
   * from anyone who may not see margin — a dashboard aggregate is still a leak
   * (I-2, AGENTS.md §5.3).
   */
  async owner(principal: Principal) {
    const [gmv, receivable, byMedia] = await Promise.all([
      this.prisma.campaignBooking.aggregate({ _sum: { sellingPrice: true } }),
      this.prisma.invoice.aggregate({
        where: { status: 'ISSUED' },
        _sum: { totalAmount: true },
      }),
      this.prisma.campaignBooking.groupBy({
        by: ['mediaType'],
        _sum: { sellingPrice: true, portalMargin: true },
        _count: { _all: true },
      }),
    ]);

    const base = {
      gmv: (gmv._sum.sellingPrice ?? new Decimal(0)).toFixed(2),
      outstandingReceivable: (receivable._sum.totalAmount ?? new Decimal(0)).toFixed(2),
      byMedia: byMedia.map((m) => ({
        mediaType: m.mediaType,
        bookings: m._count._all,
        advertiserRevenue: (m._sum.sellingPrice ?? new Decimal(0)).toFixed(2),
      })),
    };

    if (!canSeeMargin(principal.role)) return base;

    const payable = await this.prisma.commission.aggregate({ _sum: { partnerPayable: true } });
    const margin = await this.prisma.campaignBooking.aggregate({ _sum: { portalMargin: true } });
    return {
      ...base,
      portalRevenue: (margin._sum.portalMargin ?? new Decimal(0)).toFixed(2),
      partnerPayable: (payable._sum.partnerPayable ?? new Decimal(0)).toFixed(2),
      byMedia: byMedia.map((m) => ({
        mediaType: m.mediaType,
        bookings: m._count._all,
        advertiserRevenue: (m._sum.sellingPrice ?? new Decimal(0)).toFixed(2),
        portalRevenue: (m._sum.portalMargin ?? new Decimal(0)).toFixed(2),
      })),
    };
  }

  /** Partner dashboard (FR-MPP-01) — own orders and revenue only. */
  async partner(principal: Principal) {
    const where = bookingsVisibleTo(principal);
    const [byStatus, revenue, invoices] = await Promise.all([
      this.prisma.campaignBooking.groupBy({ by: ['status'], where, _count: { _all: true } }),
      this.prisma.commission.aggregate({
        where: { booking: where },
        _sum: { partnerPayable: true },
      }),
      this.prisma.invoice.count({ where: invoicesVisibleTo(principal) }),
    ]);
    return {
      byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])),
      // partnerPayable is what the partner is owed — legitimately theirs to see.
      // computedAmount (the portal's cut) is deliberately absent (I-2).
      settlementPending: (revenue._sum.partnerPayable ?? new Decimal(0)).toFixed(2),
      invoiceCount: invoices,
    };
  }
}
