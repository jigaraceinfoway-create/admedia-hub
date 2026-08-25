/**
 * Booking status lifecycle — SRS §9.1.
 * The allowed-transition graph lives in the API's status engine (I-5); this is
 * only the vocabulary, shared so the web app can render it without duplicating it.
 */
export const BOOKING_STATUSES = [
  'DRAFT',
  'QUOTATION_GENERATED',
  'SUBMITTED',
  'UNDER_ADMIN_REVIEW',
  'CHANGES_REQUIRED',
  'CREATIVE_REQUIRED',
  'CREATIVE_IN_PROGRESS',
  'PROOF_READY',
  'AWAITING_ADVERTISER_APPROVAL',
  'REVISION_REQUESTED',
  'CREATIVE_APPROVED',
  'AWAITING_PAYMENT',
  'PAYMENT_CONFIRMED',
  'RELEASE_ORDER_GENERATED',
  'SENT_TO_MEDIA_PARTNER',
  'MEDIA_CONFIRMED',
  'SCHEDULED',
  'PUBLISHED',
  'PROOF_RECEIVED',
  'COMPLETED',
  'SETTLEMENT_PENDING',
  'SETTLED',
  'CANCELLED',
  'REFUND_PENDING',
  'REFUNDED',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** No transition may leave these (SRS §9.1 / AGENTS.md appendix). */
export const TERMINAL_STATUSES: readonly BookingStatus[] = ['SETTLED', 'REFUNDED', 'CANCELLED'];
