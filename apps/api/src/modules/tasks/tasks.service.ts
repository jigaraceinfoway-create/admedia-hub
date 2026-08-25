import { Injectable } from '@nestjs/common';
import { BookingStatus, Prisma, TaskState, TaskTeam } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { Principal } from '../../common/principal';
import { isPortalStaff } from '../../common/principal';
import { deriveSlaState, hoursRemaining } from './sla';

/**
 * Which status transitions spawn operational work, and for whom (FR-TSK-01).
 *
 * Configuration-shaped rather than scattered through the status engine, so the
 * mapping is inspectable in one place.
 */
const TASK_TRIGGERS: Partial<Record<BookingStatus, { taskType: string; team: TaskTeam }>> = {
  SUBMITTED: { taskType: 'ADMIN_REVIEW', team: TaskTeam.BOOKING },
  CREATIVE_REQUIRED: { taskType: 'FIRST_CREATIVE_DRAFT', team: TaskTeam.DESIGN },
  AWAITING_ADVERTISER_APPROVAL: { taskType: 'FIRST_CREATIVE_DRAFT', team: TaskTeam.DESIGN },
  SENT_TO_MEDIA_PARTNER: { taskType: 'MEDIA_CONFIRMATION', team: TaskTeam.MEDIA_COORDINATION },
  COMPLETED: { taskType: 'INVOICE_ISSUE', team: TaskTeam.FINANCE },
};

/** Fallback when no SLA target row exists for a task type. */
const DEFAULT_TARGET_HOURS = 24;
const DEFAULT_AMBER_RATIO = 0.75;

@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Create the task a status change implies, inside the caller's transaction.
   *
   * Takes the transaction client so the task commits with the status change and
   * its history — a booking that advanced without its task would leave work
   * silently undone (I-5, I-6).
   */
  async createForTransition(
    tx: Prisma.TransactionClient,
    bookingId: string,
    newStatus: BookingStatus,
    now: Date,
  ): Promise<void> {
    const trigger = TASK_TRIGGERS[newStatus];
    if (!trigger) return;

    const target = await tx.slaTarget.findUnique({ where: { taskType: trigger.taskType } });
    const targetHours = target?.targetHours ?? DEFAULT_TARGET_HOURS;

    await tx.task.create({
      data: {
        taskType: trigger.taskType,
        team: trigger.team,
        state: TaskState.OPEN,
        bookingId,
        // The deadline is stored, not derived on read: changing an SLA target
        // later must not retroactively breach tasks that were already in flight.
        dueAt: new Date(now.getTime() + targetHours * 3_600_000),
      },
    });
  }

  /**
   * Task queue with live SLA colouring (FR-TSK-02, US-ADM-03).
   *
   * Breached tasks sort to the top, since that is the list an admin opens to
   * find what needs intervening on.
   */
  async list(principal: Principal, now: Date = new Date()) {
    if (!isPortalStaff(principal.role)) {
      // Tasks are internal operational work; advertisers and partners have none.
      return { items: [], breached: 0 };
    }

    const [rows, targets] = await Promise.all([
      this.prisma.task.findMany({
        where: { state: { in: [TaskState.OPEN, TaskState.IN_PROGRESS] } },
        orderBy: { dueAt: 'asc' },
        take: 100,
        select: {
          id: true,
          taskType: true,
          team: true,
          state: true,
          dueAt: true,
          createdAt: true,
          completedAt: true,
          booking: { select: { reference: true } },
          assignedTo: { select: { fullName: true } },
        },
      }),
      this.prisma.slaTarget.findMany({ select: { taskType: true, amberAtRatio: true } }),
    ]);

    const ratioByType = new Map(
      targets.map((t) => [t.taskType, Number(t.amberAtRatio.toFixed(2))]),
    );

    const items = rows.map((row) => {
      const amberAtRatio = ratioByType.get(row.taskType) ?? DEFAULT_AMBER_RATIO;
      let slaState: string;
      try {
        slaState = deriveSlaState({
          createdAt: row.createdAt,
          dueAt: row.dueAt,
          now,
          amberAtRatio,
          completedAt: row.completedAt,
        });
      } catch {
        // A malformed window must not take the whole dashboard down.
        slaState = 'RED';
      }
      return {
        id: row.id,
        taskType: row.taskType,
        team: row.team,
        state: row.state,
        slaState,
        hoursRemaining: hoursRemaining(row.dueAt, now),
        dueAt: row.dueAt,
        bookingReference: row.booking?.reference ?? null,
        assignedTo: row.assignedTo?.fullName ?? null,
      };
    });

    // Red first, then Amber, then by soonest deadline.
    const rank: Record<string, number> = { RED: 0, AMBER: 1, GREEN: 2 };
    items.sort(
      (a, b) =>
        (rank[a.slaState] ?? 3) - (rank[b.slaState] ?? 3) ||
        a.dueAt.getTime() - b.dueAt.getTime(),
    );

    return { items, breached: items.filter((i) => i.slaState === 'RED').length };
  }

  async complete(principal: Principal, taskId: string) {
    return this.prisma.task.update({
      where: { id: taskId },
      data: {
        state: TaskState.DONE,
        completedAt: new Date(),
        assignedToId: principal.userId,
      },
      select: { id: true, state: true, completedAt: true },
    });
  }
}
