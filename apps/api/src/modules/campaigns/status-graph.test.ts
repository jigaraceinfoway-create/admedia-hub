import { BookingStatus } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { ALLOWED_TRANSITIONS, canTransition, isTerminal, TERMINAL_STATUSES } from './status-graph';

const ALL_STATUSES = Object.keys(ALLOWED_TRANSITIONS) as BookingStatus[];

describe('the status transition graph (I-5, FR-CAM-02)', () => {
  it('covers every status in the schema, so no status is silently unreachable', () => {
    const schemaStatuses = Object.values(BookingStatus);
    expect(ALL_STATUSES.sort()).toEqual([...schemaStatuses].sort());
  });

  it('only ever names a status that exists', () => {
    for (const [from, targets] of Object.entries(ALLOWED_TRANSITIONS)) {
      for (const to of targets) {
        expect(ALL_STATUSES, `${from} -> ${to}`).toContain(to);
      }
    }
  });

  it('accepts every transition the graph declares', () => {
    for (const [from, targets] of Object.entries(ALLOWED_TRANSITIONS)) {
      for (const to of targets) {
        expect(canTransition(from as BookingStatus, to), `${from} -> ${to}`).toBe(true);
      }
    }
  });

  it.each([
    ['SCHEDULED', 'SETTLED'],
    ['DRAFT', 'PUBLISHED'],
    ['SUBMITTED', 'COMPLETED'],
    ['AWAITING_PAYMENT', 'SCHEDULED'],
    ['CREATIVE_REQUIRED', 'CREATIVE_APPROVED'],
    ['PAYMENT_CONFIRMED', 'PUBLISHED'],
  ] as const)('rejects a transition from %s directly to %s', (from, to) => {
    expect(canTransition(from, to)).toBe(false);
  });

  it('rejects every transition out of a terminal state', () => {
    for (const terminal of TERMINAL_STATUSES) {
      expect(isTerminal(terminal)).toBe(true);
      expect(ALLOWED_TRANSITIONS[terminal]).toEqual([]);
      for (const to of ALL_STATUSES) {
        expect(canTransition(terminal, to), `${terminal} -> ${to}`).toBe(false);
      }
    }
  });

  it('keeps a cancelled-and-paid booking on the refund path (SRS §3.10)', () => {
    // CANCELLED is terminal only when nothing is owed back; a paid booking must
    // still be able to reach REFUNDED.
    expect(canTransition('CANCELLED', 'REFUND_PENDING')).toBe(true);
    expect(canTransition('REFUND_PENDING', 'REFUNDED')).toBe(true);
    expect(canTransition('CANCELLED', 'REFUNDED')).toBe(false);
    expect(canTransition('CANCELLED', 'SCHEDULED')).toBe(false);
  });

  it('never allows a booking to re-enter DRAFT once submitted', () => {
    for (const from of ALL_STATUSES) {
      if (from === 'QUOTATION_GENERATED') continue; // an unsent quote may be reopened
      expect(canTransition(from, 'DRAFT'), `${from} -> DRAFT`).toBe(false);
    }
  });

  it('reaches every non-initial status from somewhere, so none is orphaned', () => {
    const reachable = new Set(Object.values(ALLOWED_TRANSITIONS).flat());
    for (const status of ALL_STATUSES) {
      if (status === 'DRAFT') continue; // the entry point
      expect(reachable.has(status), `${status} is unreachable`).toBe(true);
    }
  });
});
