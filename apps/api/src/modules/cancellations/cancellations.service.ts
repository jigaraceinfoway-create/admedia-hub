import { Injectable } from '@nestjs/common';
import { ApprovalState, ApprovalType, Prisma, RefundStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { BookingsService } from '../campaigns/bookings.service';
import { StatusEngineService } from '../campaigns/status-engine.service';
import { ApprovalsService } from '../approvals/approvals.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { Principal } from '../../common/principal';
import { calculateRefund, type CancellationPolicy } from './refund-calculator';
import {
  BookingNotCancellableError,
  NoCancellationPolicyError,
  RefundAlreadyProcessedError,
  RefundNotApprovedError,
} from './cancellations.errors';

/** Statuses past the point of cancellation (SRS §3.10 — not yet Completed). */
const NON_CANCELLABLE = new Set([
  'COMPLETED',
  'SETTLEMENT_PENDING',
  'SETTLED',
  'CANCELLED',
  'REFUND_PENDING',
  'REFUNDED',
]);

const MS_PER_DAY = 86_400_000;

@Injectable()
export class CancellationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly statusEngine: StatusEngineService,
    private readonly approvals: ApprovalsService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Load the applicable policy: the partner's own, else the portal default. */
  private async resolvePolicy(mediaPartnerId: string | null): Promise<CancellationPolicy> {
    const bands = await this.prisma.cancellationBand.findMany({
      where: { isActive: true, mediaPartnerId },
      orderBy: { minDaysBefore: 'asc' },
    });

    const effective =
      bands.length > 0
        ? bands
        : await this.prisma.cancellationBand.findMany({
            where: { isActive: true, mediaPartnerId: null },
            orderBy: { minDaysBefore: 'asc' },
          });
    if (effective.length === 0) throw new NoCancellationPolicyError();

    const portalFee = await this.prisma.portalPolicy.findUnique({
      where: { key: 'CANCELLATION_FEE_PERCENT' },
    });

    return {
      mediaBands: effective.map((b) => ({
        minDaysBefore: b.minDaysBefore,
        maxDaysBefore: b.maxDaysBefore,
        percentage: b.percentage.toFixed(4),
      })),
      portalFeePercentage: (portalFee?.value ?? new Prisma.Decimal(0)).toFixed(4),
    };
  }

  /**
   * Price a cancellation without committing to it (FR-CAN-01).
   *
   * Read-only on purpose: an advertiser should be able to see what cancelling
   * would cost before deciding.
   */
  async quote(principal: Principal, bookingId: string, now: Date = new Date()) {
    await this.bookings.findOne(principal, bookingId);

    const booking = await this.prisma.campaignBooking.findUniqueOrThrow({
      where: { id: bookingId },
      select: {
        status: true,
        sellingPrice: true,
        creativeFee: true,
        publicationDate: true,
        items: {
          take: 1,
          select: {
            edition: {
              select: { publication: { select: { mediaPartner: { select: { id: true } } } } },
            },
          },
        },
      },
    });

    if (NON_CANCELLABLE.has(booking.status)) {
      throw new BookingNotCancellableError(booking.status);
    }

    const policy = await this.resolvePolicy(
      booking.items[0]?.edition.publication.mediaPartner.id ?? null,
    );

    // Whole days, floored: a cancellation 1.9 days out is "1 day before", the
    // stricter band. Rounding up would hand the advertiser the cheaper tier.
    const daysBefore = Math.max(
      0,
      Math.floor((booking.publicationDate.getTime() - now.getTime()) / MS_PER_DAY),
    );

    return calculateRefund({
      grossAmount: booking.sellingPrice.toFixed(2),
      daysBeforePublication: daysBefore,
      creativeChargeIncurred: booking.creativeFee.toFixed(2),
      policy,
    });
  }

  /**
   * Cancel a booking and raise the refund for approval (FR-CAN-02, SRS §3.10).
   *
   * The refund is created PENDING and routed through the approval matrix; money
   * only moves once someone with the authority says so.
   */
  async cancel(principal: Principal, bookingId: string, reason?: string, now: Date = new Date()) {
    const breakdown = await this.quote(principal, bookingId, now);

    const count = await this.prisma.refund.count();
    const reference = `REF-2026-${String(count + 1).padStart(5, '0')}`;

    const refund = await this.prisma.$transaction(async (tx) => {
      return tx.refund.create({
        data: {
          reference,
          bookingId,
          status: RefundStatus.PENDING,
          grossAmount: breakdown.grossAmount,
          mediaCancellationCharge: breakdown.mediaCancellationCharge,
          creativeCharge: breakdown.creativeCharge,
          portalCancellationFee: breakdown.portalCancellationFee,
          netRefundAmount: breakdown.netRefundAmount,
        },
        select: { id: true, reference: true, netRefundAmount: true, status: true },
      });
    });

    // Status moves through the engine, never by direct write (I-5).
    await this.statusEngine.transition({
      bookingId,
      to: 'CANCELLED',
      actorId: principal.userId,
      remarks: reason ?? `Cancelled — ${breakdown.appliedBand}`,
    });

    if (Number(breakdown.netRefundAmount) > 0) {
      await this.statusEngine.transition({
        bookingId,
        to: 'REFUND_PENDING',
        actorId: principal.userId,
        remarks: `Refund ${reference} raised for approval`,
      });

      await this.approvals.request(
        principal,
        ApprovalType.REFUND,
        bookingId,
        breakdown.netRefundAmount,
        `Refund ${reference}: ${breakdown.appliedBand}`,
      );
    }

    return { refund, breakdown };
  }

  /**
   * Process an approved refund: issue the credit note and settle (US-FIN-03).
   *
   * Refuses unless an APPROVED refund approval exists for this booking — the
   * approval matrix is not advisory.
   */
  async process(principal: Principal, refundId: string, paymentReference: string) {
    const refund = await this.prisma.refund.findUniqueOrThrow({
      where: { id: refundId },
      select: {
        id: true,
        reference: true,
        status: true,
        bookingId: true,
        netRefundAmount: true,
      },
    });
    await this.bookings.findOne(principal, refund.bookingId);

    if (refund.status === RefundStatus.PROCESSED) throw new RefundAlreadyProcessedError();

    const approval = await this.prisma.approvalRequest.findFirst({
      where: {
        bookingId: refund.bookingId,
        type: ApprovalType.REFUND,
        state: ApprovalState.APPROVED,
      },
      select: { id: true },
    });
    if (!approval) throw new RefundNotApprovedError();

    const invoice = await this.prisma.invoice.findFirst({
      where: { bookingId: refund.bookingId },
      select: { id: true },
    });

    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.refund.update({
        where: { id: refundId },
        data: { status: RefundStatus.PROCESSED, processedAt: new Date() },
        select: { id: true, reference: true, netRefundAmount: true, status: true },
      });

      let creditNote = null;
      if (invoice) {
        const noteCount = await tx.creditNote.count();
        creditNote = await tx.creditNote.create({
          data: {
            reference: `CN-2026-${String(noteCount + 1).padStart(5, '0')}`,
            invoiceId: invoice.id,
            amount: refund.netRefundAmount,
            reason: `Refund ${refund.reference}`,
          },
          select: { id: true, reference: true, amount: true },
        });
      }

      // Financial-impacting action: audit commits with it (I-6).
      await tx.auditLog.create({
        data: {
          entityType: 'refund',
          entityId: refundId,
          action: 'refund_processed',
          oldValue: { status: refund.status } as Prisma.InputJsonValue,
          newValue: {
            status: RefundStatus.PROCESSED,
            amount: refund.netRefundAmount.toFixed(2),
            paymentReference,
          } as Prisma.InputJsonValue,
          performedById: principal.userId,
        },
      });

      return { refund: updated, creditNote };
    });

    await this.statusEngine.transition({
      bookingId: refund.bookingId,
      to: 'REFUNDED',
      actorId: principal.userId,
      remarks: `Refund ${refund.reference} processed (${paymentReference})`,
    });

    await this.notifications.notify(
      principal.userId,
      'REFUND_PROCESSED',
      { reference: refund.reference, amount: refund.netRefundAmount.toFixed(2) },
      refund.bookingId,
    );

    return result;
  }

  async listForBooking(principal: Principal, bookingId: string) {
    await this.bookings.findOne(principal, bookingId);
    return this.prisma.refund.findMany({
      where: { bookingId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        reference: true,
        status: true,
        grossAmount: true,
        mediaCancellationCharge: true,
        creativeCharge: true,
        portalCancellationFee: true,
        netRefundAmount: true,
        processedAt: true,
      },
    });
  }
}
