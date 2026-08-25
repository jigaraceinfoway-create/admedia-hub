import { Injectable } from '@nestjs/common';
import { ApprovalState, ApprovalType, Prisma } from '@prisma/client';
import { Decimal } from 'decimal.js';
import { PrismaService } from '../../prisma/prisma.service';
import { BookingsService } from '../campaigns/bookings.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { Principal } from '../../common/principal';
import { resolveApproverRole } from './approval-matrix';
import {
  ApprovalAlreadyDecidedError,
  NoApprovalTierError,
  SelfApprovalBeyondLimitError,
} from './approvals.errors';

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Raise an approval request, routed to the correct tier (FR-APR-03).
   *
   * The tier is resolved and STORED at creation. Reading it live at decision
   * time would let a threshold change mid-flight silently move an in-progress
   * request to a cheaper approver.
   */
  async request(principal: Principal, type: ApprovalType, bookingId: string, value: string, remarks?: string) {
    await this.bookings.findOne(principal, bookingId);

    const thresholds = await this.prisma.approvalThreshold.findMany({
      where: { type, isActive: true },
      orderBy: { minValue: 'asc' },
      select: { minValue: true, maxValue: true, approverRole: true },
    });

    const decimalValue = new Decimal(value);
    const requiredRole = resolveApproverRole(thresholds, decimalValue);
    if (!requiredRole) throw new NoApprovalTierError(type, value);

    const created = await this.prisma.approvalRequest.create({
      data: {
        type,
        bookingId,
        value,
        requiredRole,
        requestedById: principal.userId,
        remarks,
      },
      select: { id: true, type: true, value: true, requiredRole: true, state: true, createdAt: true },
    });

    // Notify everyone holding the required role — an approval nobody is told
    // about is an approval that never happens.
    const approvers = await this.prisma.user.findMany({
      where: { role: requiredRole, isActive: true },
      select: { id: true },
    });
    const booking = await this.prisma.campaignBooking.findUnique({
      where: { id: bookingId },
      select: { reference: true },
    });
    for (const approver of approvers) {
      await this.notifications.notify(
        approver.id,
        'APPROVAL_REQUIRED',
        { reference: booking?.reference ?? bookingId, type, value },
        bookingId,
      );
    }

    return created;
  }

  /** Requests this caller is entitled to decide. */
  async pendingFor(principal: Principal) {
    return this.prisma.approvalRequest.findMany({
      where: { state: ApprovalState.PENDING, requiredRole: principal.role },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        type: true,
        value: true,
        requiredRole: true,
        createdAt: true,
        remarks: true,
        booking: { select: { reference: true } },
        requestedBy: { select: { fullName: true, role: true } },
      },
    });
  }

  /**
   * Decide a request.
   *
   * Two separate checks: the caller must hold the required role, AND may not be
   * the person who raised it. An admin cannot approve past their own limit
   * (US-ADM-01) because the required role was fixed when the request was made.
   */
  async decide(
    principal: Principal,
    approvalId: string,
    decision: 'APPROVED' | 'REJECTED',
    remarks?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const req = await tx.approvalRequest.findUnique({
        where: { id: approvalId },
        select: {
          id: true,
          state: true,
          type: true,
          value: true,
          requiredRole: true,
          requestedById: true,
          bookingId: true,
        },
      });
      if (!req) throw new ApprovalAlreadyDecidedError();
      if (req.state !== ApprovalState.PENDING) throw new ApprovalAlreadyDecidedError();

      if (principal.role !== req.requiredRole) {
        throw new SelfApprovalBeyondLimitError(req.requiredRole);
      }
      if (req.requestedById === principal.userId) {
        // Separation of duties: raising and approving your own discount defeats
        // the entire matrix.
        throw new SelfApprovalBeyondLimitError(req.requiredRole);
      }

      const updated = await tx.approvalRequest.update({
        where: { id: approvalId },
        data: {
          state: decision === 'APPROVED' ? ApprovalState.APPROVED : ApprovalState.REJECTED,
          decidedById: principal.userId,
          decidedAt: new Date(),
          remarks,
        },
        select: { id: true, state: true, type: true, value: true },
      });

      // Financial-impacting decision: audit commits with it (I-6).
      await tx.auditLog.create({
        data: {
          entityType: 'approval_request',
          entityId: approvalId,
          action: `approval_${decision.toLowerCase()}`,
          oldValue: { state: ApprovalState.PENDING } as Prisma.InputJsonValue,
          newValue: {
            state: updated.state,
            type: req.type,
            value: req.value.toString(),
          } as Prisma.InputJsonValue,
          performedById: principal.userId,
        },
      });

      return updated;
    });
  }
}
