import { describe, expect, it } from 'vitest';
import { NOTIFICATION_EVENTS, renderSubject } from './notification-events';

describe('notification templates (FR-NOT-01)', () => {
  it('covers the lifecycle events BRD §44 lists', () => {
    const keys = Object.keys(NOTIFICATION_EVENTS);
    for (const required of [
      'QUOTE_GENERATED',
      'APPROVAL_REQUIRED',
      'PAYMENT_RECEIVED',
      'PUBLISHED',
      'INVOICE_GENERATED',
    ]) {
      expect(keys).toContain(required);
    }
  });

  it('declares at least one channel for every event', () => {
    for (const [name, template] of Object.entries(NOTIFICATION_EVENTS)) {
      expect(template.channels.length, `${name} has no channel`).toBeGreaterThan(0);
    }
  });

  it('substitutes placeholders in the subject', () => {
    expect(renderSubject('INVOICE_GENERATED', { reference: 'INV-2026-00007' })).toBe(
      'Invoice INV-2026-00007',
    );
  });

  it('renders an empty string for a missing variable rather than leaking the token', () => {
    // "Invoice {{reference}}" reaching a customer looks broken; an empty gap
    // is merely terse.
    expect(renderSubject('INVOICE_GENERATED', {})).toBe('Invoice ');
  });

  it('renders every body without throwing on absent variables', () => {
    for (const [name, template] of Object.entries(NOTIFICATION_EVENTS)) {
      expect(() => template.body({}), `${name} body threw`).not.toThrow();
    }
  });

  it('never routes an SLA breach to an external channel', () => {
    // Internal operational noise must not reach advertisers or partners.
    expect(NOTIFICATION_EVENTS.SLA_BREACHED.channels).toEqual(['IN_PORTAL']);
  });
});
