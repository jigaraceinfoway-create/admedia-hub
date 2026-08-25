import { describe, expect, it } from 'vitest';
import { deriveSlaState, hoursRemaining, SlaError } from './sla';

const created = new Date('2026-09-01T00:00:00Z');
const due = new Date('2026-09-01T08:00:00Z'); // an 8-hour window
const base = { createdAt: created, dueAt: due, amberAtRatio: 0.75 };

describe('SLA state derivation (FR-TSK-02)', () => {
  it.each([
    ['just created', '2026-09-01T00:00:00Z', 'GREEN'],
    ['halfway', '2026-09-01T04:00:00Z', 'GREEN'],
    ['just before the amber threshold', '2026-09-01T05:59:00Z', 'GREEN'],
    ['exactly at the amber threshold (6h of 8h)', '2026-09-01T06:00:00Z', 'AMBER'],
    ['past amber, before due', '2026-09-01T07:59:00Z', 'AMBER'],
    ['exactly at the deadline', '2026-09-01T08:00:00Z', 'AMBER'],
    ['one second past the deadline', '2026-09-01T08:00:01Z', 'RED'],
    ['long overdue', '2026-09-05T00:00:00Z', 'RED'],
  ])('is %s -> %s', (_label, nowIso, expected) => {
    expect(deriveSlaState({ ...base, now: new Date(nowIso) })).toBe(expected);
  });

  it('scores a completed task on when it finished, not on the current time', () => {
    // Without this, every historical task turns red as the clock moves on.
    const state = deriveSlaState({
      ...base,
      now: new Date('2026-12-01T00:00:00Z'),
      completedAt: new Date('2026-09-01T02:00:00Z'),
    });
    expect(state).toBe('GREEN');
  });

  it('still reports RED for a task completed after its deadline', () => {
    const state = deriveSlaState({
      ...base,
      now: new Date('2026-12-01T00:00:00Z'),
      completedAt: new Date('2026-09-01T09:00:00Z'),
    });
    expect(state).toBe('RED');
  });

  it('honours a different amber ratio', () => {
    const at50 = deriveSlaState({
      ...base,
      amberAtRatio: 0.5,
      now: new Date('2026-09-01T04:00:00Z'),
    });
    expect(at50).toBe('AMBER');
  });

  it('rejects a non-positive window rather than dividing by zero', () => {
    expect(() =>
      deriveSlaState({ ...base, dueAt: created, now: created }),
    ).toThrow(SlaError);
  });

  it.each([0, 1, -0.5, 1.5])('rejects an out-of-range amber ratio: %s', (ratio) => {
    expect(() => deriveSlaState({ ...base, amberAtRatio: ratio, now: created })).toThrow(SlaError);
  });

  it('reports hours remaining, negative once breached', () => {
    expect(hoursRemaining(due, new Date('2026-09-01T05:00:00Z'))).toBe(3);
    expect(hoursRemaining(due, new Date('2026-09-01T10:00:00Z'))).toBe(-2);
  });
});
