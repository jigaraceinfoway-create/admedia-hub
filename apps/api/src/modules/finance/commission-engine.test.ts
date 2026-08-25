import { describe, expect, it } from 'vitest';
import { computeCommission, CommissionError } from './commission-engine';

const SLABS = [
  { minAmount: '0', maxAmount: '50000', percentage: '10' },
  { minAmount: '50000', maxAmount: '200000', percentage: '12.5' },
  { minAmount: '200000', maxAmount: null, percentage: '15' },
];

describe('commission engine (FR-COM-01)', () => {
  it('computes PERCENTAGE commission to the paisa', () => {
    const r = computeCommission({
      model: 'PERCENTAGE',
      value: '12.5',
      sellingPrice: '60000.00',
      partnerCost: '45000.00',
    });
    expect(r.commission).toBe('7500.00');
    expect(r.partnerPayable).toBe('52500.00');
  });

  it('computes FIXED commission independent of price', () => {
    const r = computeCommission({
      model: 'FIXED',
      value: '2500',
      sellingPrice: '60000.00',
      partnerCost: '45000.00',
    });
    expect(r.commission).toBe('2500.00');
    expect(r.partnerPayable).toBe('57500.00');
  });

  it('computes MARGIN as selling minus partner cost (US-FIN-02)', () => {
    const r = computeCommission({
      model: 'MARGIN',
      value: '0',
      sellingPrice: '60000.00',
      partnerCost: '45000.00',
    });
    expect(r.commission).toBe('15000.00');
    // The partner receives exactly their cost back under the margin model.
    expect(r.partnerPayable).toBe('45000.00');
  });

  it.each([
    ['below the first boundary', '25000.00', '2500.00'],
    ['inside the middle band', '100000.00', '12500.00'],
    ['above the last boundary', '300000.00', '45000.00'],
  ])('computes SLAB commission %s', (_label, selling, expected) => {
    const r = computeCommission({
      model: 'SLAB',
      value: '0',
      sellingPrice: selling,
      partnerCost: '0',
      slabs: SLABS,
    });
    expect(r.commission).toBe(expected);
  });

  it('places a value exactly on a slab boundary in the higher band', () => {
    // 50000 at 10% would be 5000; at 12.5% it is 6250. Boundaries must not be
    // ambiguous, or the same booking pays differently depending on read order.
    const r = computeCommission({
      model: 'SLAB',
      value: '0',
      sellingPrice: '50000.00',
      partnerCost: '0',
      slabs: SLABS,
    });
    expect(r.commission).toBe('6250.00');
  });

  it('rounds half-up at the money boundary', () => {
    const r = computeCommission({
      model: 'PERCENTAGE',
      value: '33.333',
      sellingPrice: '100.00',
      partnerCost: '0',
    });
    // 33.333 -> 33.333 rounds to 33.33
    expect(r.commission).toBe('33.33');
    expect(r.partnerPayable).toBe('66.67');
  });

  it('always reconciles: commission + payable == sellingPrice', () => {
    let seed = 7;
    const next = (max: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % max;
    };
    for (let i = 0; i < 200; i++) {
      const selling = `${next(500000)}.${String(next(100)).padStart(2, '0')}`;
      const cost = `${next(400000)}.00`;
      for (const model of ['PERCENTAGE', 'FIXED', 'MARGIN'] as const) {
        const r = computeCommission({
          model,
          value: `${next(30)}`,
          sellingPrice: selling,
          partnerCost: cost,
        });
        const sum = Number(r.commission) + Number(r.partnerPayable);
        expect(sum.toFixed(2)).toBe(Number(selling).toFixed(2));
      }
    }
  });

  it('never produces a negative payable, even when cost exceeds selling price', () => {
    const r = computeCommission({
      model: 'MARGIN',
      value: '0',
      sellingPrice: '1000.00',
      partnerCost: '5000.00',
    });
    // A loss-making booking must not invert into billing the partner.
    expect(Number(r.partnerPayable)).toBeGreaterThanOrEqual(0);
    expect(r.commission).toBe('0.00');
  });

  it('caps commission at the selling price', () => {
    const r = computeCommission({
      model: 'FIXED',
      value: '999999',
      sellingPrice: '1000.00',
      partnerCost: '0',
    });
    expect(r.commission).toBe('1000.00');
    expect(r.partnerPayable).toBe('0.00');
  });

  it('fails loudly when a SLAB model has no slabs or no covering band', () => {
    expect(() =>
      computeCommission({ model: 'SLAB', value: '0', sellingPrice: '100', partnerCost: '0' }),
    ).toThrow(CommissionError);
    expect(() =>
      computeCommission({
        model: 'SLAB',
        value: '0',
        sellingPrice: '100',
        partnerCost: '0',
        slabs: [{ minAmount: '500', maxAmount: '900', percentage: '5' }],
      }),
    ).toThrow(/No commission slab covers/);
  });

  it('rejects a negative selling price', () => {
    expect(() =>
      computeCommission({ model: 'FIXED', value: '1', sellingPrice: '-1', partnerCost: '0' }),
    ).toThrow(CommissionError);
  });
});
