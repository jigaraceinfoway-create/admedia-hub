import type { NotificationChannel } from '@prisma/client';

/**
 * The lifecycle events that notify someone (FR-NOT-01, BRD §44).
 *
 * Templates live beside the event so the copy and its trigger cannot drift.
 * Channel selection is per-event configuration rather than a hard-coded rule,
 * because Operations changes it without engineering (I-10).
 */
export interface NotificationTemplate {
  readonly subject: string;
  readonly body: (vars: Record<string, string>) => string;
  readonly channels: readonly NotificationChannel[];
}

export const NOTIFICATION_EVENTS = {
  QUOTE_GENERATED: {
    subject: 'Your quotation {{reference}} is ready',
    body: (v) => `Quotation ${v.reference} for ${v.total} is ready to review.`,
    channels: ['EMAIL', 'IN_PORTAL'],
  },
  BOOKING_SUBMITTED: {
    subject: 'Booking {{reference}} submitted',
    body: (v) => `Booking ${v.reference} has been submitted and is awaiting review.`,
    channels: ['EMAIL', 'IN_PORTAL'],
  },
  APPROVAL_REQUIRED: {
    subject: 'Approval required for booking {{reference}}',
    body: (v) => `A ${v.type} of ${v.value} on booking ${v.reference} needs your approval.`,
    channels: ['EMAIL', 'IN_PORTAL'],
  },
  CREATIVE_READY_FOR_REVIEW: {
    subject: 'Creative ready for your approval',
    body: (v) => `Version ${v.version} for booking ${v.reference} is ready for your review.`,
    channels: ['EMAIL', 'IN_PORTAL'],
  },
  PAYMENT_RECEIVED: {
    subject: 'Payment received for {{reference}}',
    body: (v) => `We have received ${v.amount} for booking ${v.reference}.`,
    channels: ['EMAIL', 'SMS', 'IN_PORTAL'],
  },
  RELEASE_ORDER_SENT: {
    subject: 'New Release Order {{reference}}',
    body: (v) => `Release Order ${v.reference} has been sent to you for confirmation.`,
    channels: ['EMAIL', 'IN_PORTAL'],
  },
  PUBLISHED: {
    subject: 'Your advertisement has been published',
    body: (v) => `Booking ${v.reference} was published on ${v.date}. Proof will follow shortly.`,
    channels: ['EMAIL', 'WHATSAPP', 'IN_PORTAL'],
  },
  INVOICE_GENERATED: {
    subject: 'Invoice {{reference}}',
    body: (v) => `Invoice ${v.reference} for ${v.total} has been issued.`,
    channels: ['EMAIL', 'IN_PORTAL'],
  },
  REFUND_PROCESSED: {
    subject: 'Refund processed for {{reference}}',
    body: (v) => `A refund of ${v.amount} for booking ${v.reference} has been processed.`,
    channels: ['EMAIL', 'IN_PORTAL'],
  },
  SLA_BREACHED: {
    subject: 'SLA breached: {{taskType}}',
    body: (v) => `Task ${v.taskType} on booking ${v.reference} has breached its ${v.target}h SLA.`,
    channels: ['IN_PORTAL'],
  },
} as const satisfies Record<string, NotificationTemplate>;

export type NotificationEvent = keyof typeof NOTIFICATION_EVENTS;

export const NOTIFICATION_QUEUE = 'admedia';
export const NOTIFICATION_JOB = 'notification.send';

export interface NotificationJobData {
  readonly userId: string;
  readonly event: NotificationEvent;
  readonly vars: Record<string, string>;
  readonly bookingId?: string;
}

/** Render a subject, substituting {{token}} placeholders. */
export function renderSubject(event: NotificationEvent, vars: Record<string, string>): string {
  return NOTIFICATION_EVENTS[event].subject.replace(
    /\{\{(\w+)\}\}/g,
    (_match, key: string) => vars[key] ?? '',
  );
}
