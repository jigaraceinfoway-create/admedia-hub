import { Injectable } from '@nestjs/common';
import { InvoiceStatus, Prisma, SettlementStatus } from '@prisma/client';
import { Decimal } from 'decimal.js';
import { PrismaService } from '../../prisma/prisma.service';
import { BookingsService } from '../campaigns/bookings.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { Principal } from '../../common/principal';
import { invoicesVisibleTo } from '../../common/tenant-scope';
import { canSeeMargin } from '../../common/principal';
import { computeCommission } from './commission-engine';
import { InvoiceAlreadyIssuedError, NoCommissionRuleError } from './finance.errors';

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Generate the advertiser invoice on completion (FR-FIN-01, US-FIN-01).
   *
   * Amounts come from the booking's stored breakdown rather than being
   * recomputed — the booking was priced under a specific rate card, and
   * re-pricing at invoice time could silently produce a different number (I-4).
   */
  async issueInvoice(principal: Principal, bookingId: string) {
    await this.bookings.findOne(principal, bookingId);

    const existing = await this.prisma.invoice.findFirst({
      where: { bookingId, status: { not: InvoiceStatus.CANCELLED } },
      select: { id: true },
    });
    if (existing) throw new InvoiceAlreadyIssuedError();

    const booking = await this.prisma.campaignBooking.findUniqueOrThrow({
      where: { id: bookingId },
      select: {
        id: true,
        reference: true,
        basePrice: true,
        premium: true,
        discount: true,
        creativeFee: true,
        serviceFee: true,
        tax: true,
        sellingPrice: true,
        items: {
          select: {
            id: true,
            lineTotal: true,
            edition: { select: { editionName: true, publication: { select: { name: true } } } },
          },
        },
      },
    });

    const baseAmount = new Decimal(booking.sellingPrice.toFixed(2)).minus(
      new Decimal(booking.tax.toFixed(2)),
    );
    const count = await this.prisma.invoice.count();
    const reference = `INV-2026-${String(count + 1).padStart(5, '0')}`;

    const invoice = await this.prisma.$transaction(async (tx) => {
      const created = await tx.invoice.create({
        data: {
          reference,
          bookingId,
          status: InvoiceStatus.ISSUED,
          issuedAt: new Date(),
          // Net 30 by default; advertiser credit terms refine this in Phase 3.
          dueAt: new Date(Date.now() + 30 * 86_400_000),
          baseAmount: baseAmount.toFixed(2),
          gstAmount: booking.tax.toFixed(2),
          totalAmount: booking.sellingPrice.toFixed(2),
          taxBreakdown: { gst: booking.tax.toFixed(2) } as Prisma.InputJsonValue,
        },
        select: {
          id: true,
          reference: true,
          status: true,
          baseAmount: true,
          gstAmount: true,
          totalAmount: true,
          issuedAt: true,
          dueAt: true,
        },
      });

      for (const item of booking.items) {
        await tx.invoiceItem.create({
          data: {
            invoiceId: created.id,
            bookingItemId: item.id,
            description: `${item.edition.publication.name} — ${item.edition.editionName}`,
            amount: item.lineTotal.toFixed(2),
          },
        });
      }

      await tx.auditLog.create({
        data: {
          entityType: 'invoice',
          entityId: created.id,
          action: 'invoice_issued',
          newValue: {
            reference: created.reference,
            total: created.totalAmount.toFixed(2),
          } as Prisma.InputJsonValue,
          performedById: principal.userId,
        },
      });

      return created;
    });

    await this.notifications.notify(
      principal.userId,
      'INVOICE_GENERATED',
      { reference: invoice.reference, total: invoice.totalAmount.toFixed(2) },
      bookingId,
    );

    return invoice;
  }

  /**
   * Compute the commission for a completed booking (FR-COM-01).
   *
   * The result carries partner cost implications, so it is Admin/Owner-only at
   * the controller. partnerPayable alone is what Finance and the partner see.
   */
  async computeForBooking(principal: Principal, bookingId: string) {
    await this.bookings.findOne(principal, bookingId);

    const booking = await this.prisma.campaignBooking.findUniqueOrThrow({
      where: { id: bookingId },
      select: {
        id: true,
        sellingPrice: true,
        partnerCost: true,
        items: {
          take: 1,
          select: {
            edition: {
              select: {
                publication: {
                  select: { mediaPartner: { select: { id: true, partnerName: true } } },
                },
              },
            },
          },
        },
      },
    });

    const partner = booking.items[0]?.edition.publication.mediaPartner;
    if (!partner) throw new NoCommissionRuleError('unknown partner');

    const rule = await this.prisma.commissionRule.findFirst({
      where: { mediaPartnerId: partner.id, isActive: true },
      orderBy: { effectiveFrom: 'desc' },
      include: { slabs: { orderBy: { minAmount: 'asc' } } },
    });
    if (!rule) throw new NoCommissionRuleError(partner.partnerName);

    const result = computeCommission({
      model: rule.model,
      value: rule.value.toFixed(4),
      sellingPrice: booking.sellingPrice.toFixed(2),
      partnerCost: booking.partnerCost.toFixed(2),
      slabs: rule.slabs.map((s) => ({
        minAmount: s.minAmount.toFixed(2),
        maxAmount: s.maxAmount === null ? null : s.maxAmount.toFixed(2),
        percentage: s.percentage.toFixed(4),
      })),
    });

    const commission = await this.prisma.commission.upsert({
      where: { bookingId },
      create: {
        bookingId,
        commissionRuleId: rule.id,
        model: rule.model,
        computedAmount: result.commission,
        partnerPayable: result.partnerPayable,
      },
      update: {
        commissionRuleId: rule.id,
        model: rule.model,
        computedAmount: result.commission,
        partnerPayable: result.partnerPayable,
      },
      select: { id: true, model: true, computedAmount: true, partnerPayable: true },
    });

    // computedAmount is the portal's margin by another name — withhold it from
    // anyone who may not see margin (I-2).
    return canSeeMargin(principal.role)
      ? {
          id: commission.id,
          model: commission.model,
          commission: commission.computedAmount.toFixed(2),
          partnerPayable: commission.partnerPayable.toFixed(2),
        }
      : {
          id: commission.id,
          model: commission.model,
          partnerPayable: commission.partnerPayable.toFixed(2),
        };
  }

  /** Advertiser receivable ledger, scoped (FR-FIN-04). */
  async listInvoices(principal: Principal) {
    return this.prisma.invoice.findMany({
      where: invoicesVisibleTo(principal),
      orderBy: { issuedAt: 'desc' },
      take: 50,
      select: {
        id: true,
        reference: true,
        status: true,
        baseAmount: true,
        gstAmount: true,
        totalAmount: true,
        issuedAt: true,
        dueAt: true,
        booking: { select: { reference: true } },
      },
    });
  }

  /**
   * Run a settlement for a partner over a period (FR-FIN-02, US-FIN-02).
   *
   * Aggregates unsettled commissions and links them to the settlement in one
   * transaction, so a commission can never be counted into two settlement runs.
   */
  async runSettlement(
    principal: Principal,
    mediaPartnerId: string,
    periodStart: string,
    periodEnd: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const pending = await tx.commission.findMany({
        where: {
          settlementId: null,
          commissionRule: { mediaPartnerId },
          booking: { status: { in: ['COMPLETED', 'SETTLEMENT_PENDING'] } },
        },
        select: { id: true, partnerPayable: true },
      });

      const total = pending.reduce(
        (acc, c) => acc.plus(new Decimal(c.partnerPayable.toFixed(2))),
        new Decimal(0),
      );

      const count = await tx.partnerSettlement.count();
      const settlement = await tx.partnerSettlement.create({
        data: {
          reference: `STL-2026-${String(count + 1).padStart(5, '0')}`,
          mediaPartnerId,
          periodStart: new Date(periodStart),
          periodEnd: new Date(periodEnd),
          status: SettlementStatus.PENDING,
          totalPayable: total.toFixed(2),
        },
        select: { id: true, reference: true, totalPayable: true, status: true },
      });

      if (pending.length > 0) {
        await tx.commission.updateMany({
          where: { id: { in: pending.map((c) => c.id) } },
          data: { settlementId: settlement.id },
        });
      }

      await tx.auditLog.create({
        data: {
          entityType: 'partner_settlement',
          entityId: settlement.id,
          action: 'settlement_run',
          newValue: {
            reference: settlement.reference,
            commissionCount: pending.length,
            total: total.toFixed(2),
          } as Prisma.InputJsonValue,
          performedById: principal.userId,
        },
      });

      return { ...settlement, commissionCount: pending.length };
    });
  }
}
