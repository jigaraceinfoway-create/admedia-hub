import { describe, expect, it } from 'vitest';
import { formatCirculation, formatINR } from './money';

describe('formatINR', () => {
  it('formats a decimal string in the Indian numbering system', () => {
    // 16,46,525 — lakh grouping, not the western 1,646,525.
    expect(formatINR('1646525.00')).toBe('₹16,46,525.00');
  });

  it('always shows two decimal places', () => {
    expect(formatINR('10')).toBe('₹10.00');
    expect(formatINR('10.5')).toBe('₹10.50');
  });

  it('preserves paisa exactly as the API sent them', () => {
    expect(formatINR('16465.25')).toBe('₹16,465.25');
  });

  it('renders a placeholder rather than NaN for a malformed amount', () => {
    // A malformed figure must never render as "₹NaN" on an invoice.
    expect(formatINR('not-a-number')).toBe('INR —');
    expect(formatINR('')).toBe('INR —');
  });

  it('honours a non-default currency', () => {
    expect(formatINR('10.00', 'USD')).toContain('10.00');
  });
});

describe('formatCirculation', () => {
  it('groups in the Indian numbering system', () => {
    expect(formatCirculation(420000)).toBe('4,20,000');
  });
});
