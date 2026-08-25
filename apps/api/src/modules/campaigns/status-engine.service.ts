import { Injectable } from '@nestjs/common';
import { BookingStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TasksService } from '../tasks/tasks.service';
import { InventoryService } from '../inventory/inventory.service';
import {
  BookingNotFoundError,
  ConcurrentStatusChangeError,
  InvalidStatusTransitionError,
} from './status-engine.errors';
import { canTransition } from './status-graph';

export interface TransitionRequest {
  readonly bookingId: string;
  readonly to: BookingStatus;
  readonly actorId: string;
  readonly remarks?: string;
  readonly ipAddress?: string;
}

export interface TransitionResult {
  readonly bookingId: string;
  readonly from: BookingStatus;
  readonly to: BookingStatus;
}

/**
 * The one place a booking's status may change (I-5).
 *
 * Validates against the transition graph, appends status_history and writes the
 * audit record — all inside a single transaction, so a booking can never end up
 * advanced without its history, nor audited without the change (I-6).
 */
@Injectable()
export class StatusEngineService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tasks: TasksService,
    private readonly inventory: InventoryService,
  ) {}

  async transition(request: TransitionRequest): Promise<TransitionResult> {
    const { bookingId, to, actorId, remarks, ipAddress } = request;

    return this.prisma.$transaction(async (tx) => {
      const booking = await tx.campaignBooking.findUnique({
        where: { id: bookingId },
        select: { id: true, status: true, publicationDate: true },
      });
      if (!booking) throw new BookingNotFoundError(bookingId);

      const from = booking.status;
      if (!canTransition(from, to)) throw new InvalidStatusTransitionError(from, to);

      // Guarding the UPDATE on the status we read makes this a compare-and-swap.
      // Without it, two concurrent transitions could both pass validation and
      // both append history, leaving two rows for one real change.
      const updated = await tx.campaignBooking.updateMany({
        where: { id: bookingId, status: from },
        data: { status: to },
      });
      if (updated.count !== 1) throw new ConcurrentStatusChangeError(bookingId);

      await tx.statusHistory.create({
        data: { bookingId, previousStatus: from, newStatus: to, changedById: actorId, remarks },
      });

      await tx.auditLog.create({
        data: {
          entityType: 'campaign_booking',
          entityId: bookingId,
          action: 'status_change',
          oldValue: { status: from } as Prisma.InputJsonValue,
          newValue: { status: to, remarks: remarks ?? null } as Prisma.InputJsonValue,
          performedById: actorId,
          ipAddress,
        },
      });

      // Inventory moves with the status, inside the same transaction. Reserving
      // at SUBMITTED rather than at DRAFT means an abandoned draft does not hold
      // space, while a committed booking cannot be outbid for it.
      if (to === 'SUBMITTED') {
        await this.inventory.reserve(tx, bookingId, booking.publicationDate);
      } else if (to === 'CANCELLED' || to === 'REFUNDED') {
        await this.inventory.release(tx, bookingId, booking.publicationDate);
      }

      // Auto task creation (FR-TSK-01), inside the same transaction: a booking
      // that advanced without spawning its task would leave work silently undone.
      await this.tasks.createForTransition(tx, bookingId, to, new Date());

      return { bookingId, from, to };
    });
  }
}
