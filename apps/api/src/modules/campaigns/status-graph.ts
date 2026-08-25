import { BookingStatus } from '@prisma/client';

/**
 * The allowed booking status transitions (SRS §9.1, AGENTS.md appendix).
 *
 * This graph is the single source of truth. No module writes `booking.status`
 * directly — everything goes through the status engine, which validates against
 * this map and appends to status_history in the same transaction (I-5).
 */
export const ALLOWED_TRANSITIONS: Readonly<Record<BookingStatus, readonly BookingStatus[]>> = {
  DRAFT: ['QUOTATION_GENERATED', 'SUBMITTED', 'CANCELLED'],
  QUOTATION_GENERATED: ['DRAFT', 'SUBMITTED', 'CANCELLED'],
  SUBMITTED: ['UNDER_ADMIN_REVIEW', 'CANCELLED'],
  UNDER_ADMIN_REVIEW: ['CHANGES_REQUIRED', 'CREATIVE_REQUIRED', 'AWAITING_PAYMENT', 'CANCELLED'],
  CHANGES_REQUIRED: ['SUBMITTED', 'CANCELLED'],
  CREATIVE_REQUIRED: ['CREATIVE_IN_PROGRESS', 'CANCELLED'],
  CREATIVE_IN_PROGRESS: ['PROOF_READY', 'CANCELLED'],
  PROOF_READY: ['AWAITING_ADVERTISER_APPROVAL', 'CANCELLED'],
  AWAITING_ADVERTISER_APPROVAL: ['REVISION_REQUESTED', 'CREATIVE_APPROVED', 'CANCELLED'],
  REVISION_REQUESTED: ['CREATIVE_IN_PROGRESS', 'CANCELLED'],
  // Creative is Locked here (I-9): only from this point may an RO reference it.
  CREATIVE_APPROVED: ['AWAITING_PAYMENT', 'CANCELLED'],
  AWAITING_PAYMENT: ['PAYMENT_CONFIRMED', 'CANCELLED'],
  PAYMENT_CONFIRMED: ['RELEASE_ORDER_GENERATED', 'CANCELLED'],
  RELEASE_ORDER_GENERATED: ['SENT_TO_MEDIA_PARTNER', 'CANCELLED'],
  SENT_TO_MEDIA_PARTNER: ['MEDIA_CONFIRMED', 'CHANGES_REQUIRED', 'CANCELLED'],
  MEDIA_CONFIRMED: ['SCHEDULED', 'CANCELLED'],
  SCHEDULED: ['PUBLISHED', 'CANCELLED'],
  PUBLISHED: ['PROOF_RECEIVED'],
  PROOF_RECEIVED: ['COMPLETED'],
  COMPLETED: ['SETTLEMENT_PENDING'],
  SETTLEMENT_PENDING: ['SETTLED'],

  // Terminal states. SETTLED and REFUNDED admit nothing at all. CANCELLED is
  // terminal only when no refund is due — a cancelled booking that was paid for
  // still has to route through the refund path (SRS §3.10).
  SETTLED: [],
  REFUNDED: [],
  CANCELLED: ['REFUND_PENDING'],
  REFUND_PENDING: ['REFUNDED'],
};

/** States no transition may leave (AGENTS.md appendix). */
export const TERMINAL_STATUSES: readonly BookingStatus[] = ['SETTLED', 'REFUNDED'];

export function isTerminal(status: BookingStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

export function canTransition(from: BookingStatus, to: BookingStatus): boolean {
  return (ALLOWED_TRANSITIONS[from] ?? []).includes(to);
}
