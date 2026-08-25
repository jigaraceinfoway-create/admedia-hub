import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { resolveApproverRole } from './approval-matrix';

/** Mirrors the seeded default tiers (FR-APR-03). */
const DISCOUNT_TIERS = [
  { minValue: new Decimal(0), maxValue: new Decimal(5), approverRole: 'SALES_EXECUTIVE' as const },
  { minValue: new Decimal(5), maxValue: new Decimal(10), approverRole: 'PORTAL_ADMIN' as const },
  { minValue: new Decimal(10), maxValue: null, approverRole: 'PORTAL_OWNER' as const },
];

describe('approval matrix routing (FR-APR-03)', () => {
  it.each([
    ['0%', '0', 'SALES_EXECUTIVE'],
    ['3%', '3', 'SALES_EXECUTIVE'],
    ['7%', '7', 'PORTAL_ADMIN'],
    ['15%', '15', 'PORTAL_OWNER'],
    ['100%', '100', 'PORTAL_OWNER'],
  ])('routes a %s discount to %s', (_label, value, expected) => {
    expect(resolveApproverRole(DISCOUNT_TIERS, new Decimal(value))).toBe(expected);
  });

  // AGENTS.md §5.3 names these three boundary values explicitly.
  it('routes 4.99% to the lowest tier', () => {
    expect(resolveApproverRole(DISCOUNT_TIERS, new Decimal('4.99'))).toBe('SALES_EXECUTIVE');
  });

  it('escalates exactly 5.00% to the next tier, not the lower one', () => {
    // Half-open bands: a value on the boundary belongs to the HIGHER tier.
    expect(resolveApproverRole(DISCOUNT_TIERS, new Decimal('5'))).toBe('PORTAL_ADMIN');
    expect(resolveApproverRole(DISCOUNT_TIERS, new Decimal('5.00'))).toBe('PORTAL_ADMIN');
  });

  it('routes 5.01% to the middle tier', () => {
    expect(resolveApproverRole(DISCOUNT_TIERS, new Decimal('5.01'))).toBe('PORTAL_ADMIN');
  });

  it('escalates exactly 10.00% to the top tier', () => {
    expect(resolveApproverRole(DISCOUNT_TIERS, new Decimal('10'))).toBe('PORTAL_OWNER');
  });

  it('treats a null upper bound as unbounded', () => {
    expect(resolveApproverRole(DISCOUNT_TIERS, new Decimal('999999'))).toBe('PORTAL_OWNER');
  });

  it('returns null when no tier covers the value, rather than defaulting to the lowest', () => {
    // Silently defaulting to the cheapest approver is how an unbounded discount
    // gets rubber-stamped.
    const gapped = [
      { minValue: new Decimal(0), maxValue: new Decimal(5), approverRole: 'SALES_EXECUTIVE' as const },
    ];
    expect(resolveApproverRole(gapped, new Decimal('50'))).toBeNull();
  });

  it('does not lose precision on fractional percentages', () => {
    expect(resolveApproverRole(DISCOUNT_TIERS, new Decimal('4.999999'))).toBe('SALES_EXECUTIVE');
    expect(resolveApproverRole(DISCOUNT_TIERS, new Decimal('5.000001'))).toBe('PORTAL_ADMIN');
  });
});
