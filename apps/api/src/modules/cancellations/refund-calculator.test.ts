import { describe, expect, it } from 'vitest';
import {
  calculateRefund,
  RefundCalculationError,
  type CancellationPolicy,
} from './refund-calculator';

/** Mirrors the seeded default policy. */
const POLICY: CancellationPolicy = {
  mediaBands: [
    { minDaysBefore: 0, maxDaysBefore: 2, percentage: '50' },
    { minDaysBefore: 2, maxDaysBefore: 7, percentage: '25' },
    { minDaysBefore: 7, maxDaysBefore: null, percentage: '10' },
  ],
  portalFeePercentage: '2',
};

describe('refund calculation (FR-CAN-01, SRS §3.10)', () => {
  it('reproduces the worked example in US-FIN-03 exactly', () => {
    // "media charge ₹5,000, creative charge ₹2,000 and portal fee ₹1,000
    //  deducted from a ₹50,000 booking → credit note for ₹42,000"
    const r = calculateRefund({
      grossAmount: '50000.00',
      daysBeforePublication: 7, // 10% band -> 5,000
      creativeChargeIncurred: '2000.00',
      policy: { ...POLICY, portalFeePercentage: '2' }, // 2% of 50,000 -> 1,000
    });
    expect(r.mediaCancellationCharge).toBe('5000.00');
    expect(r.creativeCharge).toBe('2000.00');
    expect(r.portalCancellationFee).toBe('1000.00');
    expect(r.netRefundAmount).toBe('42000.00');
  });

  it('always reconciles: gross − deductions == net', () => {
    let seed = 11;
    const next = (max: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % max;
    };
    for (let i = 0; i < 200; i++) {
      const gross = `${100000 + next(400000)}.${String(next(100)).padStart(2, '0')}`;
      const r = calculateRefund({
        grossAmount: gross,
        daysBeforePublication: next(30),
        creativeChargeIncurred: `${next(5000)}.00`,
        policy: POLICY,
      });
      const deductions =
        Number(r.mediaCancellationCharge) +
        Number(r.creativeCharge) +
        Number(r.portalCancellationFee);
      expect(Number(r.netRefundAmount)).toBeCloseTo(Number(r.grossAmount) - deductions, 2);
    }
  });

  it.each([
    ['same day', 0, '50'],
    ['1 day before', 1, '50'],
    ['2 days before', 2, '25'],
    ['6 days before', 6, '25'],
    ['7 days before', 7, '10'],
    ['30 days before', 30, '10'],
  ])('applies the %s band', (_label, days, percentage) => {
    const r = calculateRefund({
      grossAmount: '100000.00',
      daysBeforePublication: days,
      creativeChargeIncurred: '0',
      policy: POLICY,
    });
    const expected = (100000 * Number(percentage)) / 100;
    expect(Number(r.mediaCancellationCharge)).toBeCloseTo(expected, 2);
  });

  it('places a value exactly on a band boundary in the LOWER-charge band', () => {
    // Bands count down from publication, so "2 days before" is the start of the
    // 25% band, not the tail of the 50% one. Ambiguity here changes the refund.
    const at2 = calculateRefund({
      grossAmount: '10000.00',
      daysBeforePublication: 2,
      creativeChargeIncurred: '0',
      policy: POLICY,
    });
    expect(at2.mediaCancellationCharge).toBe('2500.00');
  });

  it('rounds half-up at the money boundary', () => {
    const r = calculateRefund({
      grossAmount: '100.05',
      daysBeforePublication: 10,
      creativeChargeIncurred: '0',
      policy: { mediaBands: [{ minDaysBefore: 0, maxDaysBefore: null, percentage: '33.333' }], portalFeePercentage: '0' },
    });
    // 100.05 x 33.333% = 33.3496... -> 33.35
    expect(r.mediaCancellationCharge).toBe('33.35');
  });

  it('floors the refund at zero when deductions exceed the booking value', () => {
    const r = calculateRefund({
      grossAmount: '5000.00',
      daysBeforePublication: 0, // 50% -> 2,500
      creativeChargeIncurred: '9000.00',
      policy: POLICY,
    });
    // A late cancellation with heavy creative work must not invert into a bill.
    expect(r.netRefundAmount).toBe('0.00');
  });

  it('refuses to price a cancellation after the publication date', () => {
    expect(() =>
      calculateRefund({
        grossAmount: '1000.00',
        daysBeforePublication: -1,
        creativeChargeIncurred: '0',
        policy: POLICY,
      }),
    ).toThrow(/already passed/);
  });

  it('records which band applied, for the credit note and audit trail', () => {
    const r = calculateRefund({
      grossAmount: '1000.00',
      daysBeforePublication: 10,
      creativeChargeIncurred: '0',
      policy: POLICY,
    });
    expect(r.appliedBand).toBe('7+ days before publication @ 10%');
  });

  it('fails loudly when no band covers the request rather than refunding in full', () => {
    expect(() =>
      calculateRefund({
        grossAmount: '1000.00',
        daysBeforePublication: 3,
        creativeChargeIncurred: '0',
        policy: { mediaBands: [{ minDaysBefore: 10, maxDaysBefore: null, percentage: '5' }], portalFeePercentage: '0' },
      }),
    ).toThrow(/No cancellation band configured/);
  });

  it.each([
    ['a negative gross amount', { grossAmount: '-1', creativeChargeIncurred: '0' }],
    ['a negative creative charge', { grossAmount: '100', creativeChargeIncurred: '-1' }],
  ])('rejects %s', (_label, patch) => {
    expect(() =>
      calculateRefund({ daysBeforePublication: 5, policy: POLICY, ...patch } as never),
    ).toThrow(RefundCalculationError);
  });

  it('rejects a fractional day count', () => {
    expect(() =>
      calculateRefund({
        grossAmount: '1000',
        daysBeforePublication: 2.5,
        creativeChargeIncurred: '0',
        policy: POLICY,
      }),
    ).toThrow(/whole number of days/);
  });
});
