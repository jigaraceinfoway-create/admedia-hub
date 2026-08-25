import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { PaymentStatus, Prisma, type PaymentMethod } from '@prisma/client';
import { Decimal } from 'decimal.js';
import { PrismaService } from '../../prisma/prisma.service';
import { BookingsService } from '../campaigns/bookings.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { Principal } from '../../common/principal';
import { PaymentAmountMismatchError, InvalidWebhookSignatureError } from './payments.errors';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Capture a payment, idempotently (I-8, FR-PAY-02, NFR-REL-01).
   *
   * Idempotency is enforced by a UNIQUE constraint on idempotency_key, not by a
   * read-then-write check. Two concurrent requests with the same key both pass
   * any "does it already exist?" test; only the database can arbitrate, so a
   * replay surfaces as P2002 and returns the ORIGINAL result.
   */
  async capture(
    principal: Principal,
    bookingId: string,
    input: {
      method: PaymentMethod;
      amount: string;
      idempotencyKey: string;
      gatewayReference?: string;
    },
  ) {
    const booking = await this.bookings.findOne(principal, bookingId);

    if (!new Decimal(input.amount).equals(new Decimal(booking.sellingPrice))) {
      throw new PaymentAmountMismatchError();
    }

    const reference = `PAY-${input.idempotencyKey.slice(0, 18).toUpperCase()}`;

    try {
      const created = await this.prisma.payment.create({
        data: {
          reference,
          bookingId,
          method: input.method,
          status: PaymentStatus.CAPTURED,
          amount: input.amount,
          idempotencyKey: input.idempotencyKey,
          gatewayReference: input.gatewayReference,
          capturedAt: new Date(),
        },
        select: {
          id: true,
          reference: true,
          status: true,
          amount: true,
          capturedAt: true,
          idempotencyKey: true,
        },
      });

      // Notified only on a genuine first capture — a replay must not re-notify.
      await this.notifications.notify(
        principal.userId,
        'PAYMENT_RECEIVED',
        { reference: booking.reference, amount: input.amount },
        bookingId,
      );

      return created;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        // Replay: return the original payment rather than erroring or charging
        // a second time. The caller cannot tell the difference, which is the point.
        const existing = await this.prisma.payment.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
          select: {
            id: true,
            reference: true,
            status: true,
            amount: true,
            capturedAt: true,
            idempotencyKey: true,
          },
        });
        if (existing) return existing;
      }
      throw error;
    }
  }

  /**
   * Verify a gateway signature before processing (AGENTS.md §8).
   *
   * Constant-time comparison: a byte-by-byte early exit leaks the expected
   * signature one character at a time.
   */
  verifySignature(rawBody: string, signature: string, secret: string): void {
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new InvalidWebhookSignatureError();
    }
  }

  /**
   * Handle a gateway webhook (I-8).
   *
   * Delivery is at-least-once, so the same event WILL arrive twice. The unique
   * (gateway, eventId) pair makes the second delivery a no-op that returns the
   * original outcome.
   */
  async handleWebhook(input: {
    gateway: string;
    eventId: string;
    eventType: string;
    payload: Record<string, unknown>;
  }): Promise<{ processed: boolean; duplicate: boolean }> {
    try {
      await this.prisma.paymentEvent.create({
        data: {
          gateway: input.gateway,
          eventId: input.eventId,
          eventType: input.eventType,
          payload: input.payload as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        this.logger.log(
          `Duplicate webhook ${input.gateway}/${input.eventId} ignored (idempotent replay)`,
        );
        return { processed: true, duplicate: true };
      }
      throw error;
    }

    return { processed: true, duplicate: false };
  }

  async listForBooking(principal: Principal, bookingId: string) {
    await this.bookings.findOne(principal, bookingId);
    return this.prisma.payment.findMany({
      where: { bookingId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, reference: true, method: true, status: true, amount: true, capturedAt: true },
    });
  }
}
