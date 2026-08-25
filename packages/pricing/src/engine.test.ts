import { describe, expect, it } from 'vitest';
import { Decimal } from './money';
import {
  assertReconciles,
  calculatePrice,
  PricingReconciliationError,
  type PricingInput,
} from './engine';
import { PricingInputError } from './strategies';
import { PricingRuleError, applyRule, describeRule, type RateRule } from './rules';
import { MoneyError, format, toDecimal } from './money';
import { registeredMedia } from './strategies';

// ─── Fixtures (factories, not shared mutable state) ──────────────────────────

const FRONT_PAGE: RateRule = {
  code: 'position:FRONT_PAGE',
  label: 'Front Page',
  kind: 'PERCENT',
  value: '100',
};
const PAGE_3: RateRule = { code: 'position:PAGE_3', label: 'Page 3', kind: 'PERCENT', value: '25' };
const FOUR_COLOUR: RateRule = {
  code: 'colour:FOUR_COLOUR',
  label: '4-Colour',
  kind: 'MULTIPLIER',
  value: '1.4',
};
const FESTIVAL: RateRule = {
  code: 'date:FESTIVAL',
  label: 'Festival edition',
  kind: 'FIXED',
  value: '500',
};
const GST_18: RateRule = { code: 'tax:GST', label: 'GST @ 18%', kind: 'PERCENT', value: '18' };

function line(overrides: Partial<PricingInput['lines'][number]> = {}) {
  return {
    outletId: 'edition-toi-ahd',
    outletName: 'Times of India — Ahmedabad',
    rateCardId: 'rc-v1',
    baseRate: '150.00',
    params: { widthCm: '10', heightCm: '4' }, // 40 sq.cm
    ...overrides,
  };
}

function input(overrides: Partial<PricingInput> = {}): PricingInput {
  return { currency: 'INR', medium: 'PRINT', lines: [line()], ...overrides };
}

// ─── Base arithmetic ────────────────────────────────────────────────────────

describe('base pricing', () => {
  it('prices a print line as rate x area', () => {
    // 150.00/sq.cm x (10cm x 4cm = 40 sq.cm) = 6000.00
    const result = calculatePrice(input());
    expect(result.baseAmount).toBe('6000.00');
    expect(result.total).toBe('6000.00');
    expect(result.lineItems[0]!.quantity).toBe('40 sq.cm');
  });

  it('carries the currency through the breakdown', () => {
    expect(calculatePrice(input()).currency).toBe('INR');
  });

  it('locks the rate card id onto each line item (I-4)', () => {
    expect(calculatePrice(input()).lineItems[0]!.rateCardId).toBe('rc-v1');
  });
});

// ─── Each premium independently, then combined (AGENTS.md §5.3) ─────────────

describe('premiums applied independently', () => {
  it('applies a PERCENT position premium', () => {
    const r = calculatePrice(input({ lines: [line({ premiumRules: [PAGE_3] })] }));
    expect(r.premiumTotal).toBe('1500.00'); // 25% of 6000
    expect(r.total).toBe('7500.00');
  });

  it('applies a MULTIPLIER colour premium as its additive equivalent', () => {
    const r = calculatePrice(input({ lines: [line({ premiumRules: [FOUR_COLOUR] })] }));
    expect(r.premiumTotal).toBe('2400.00'); // (1.4 - 1) x 6000
    expect(r.lineItems[0]!.premiums[0]!.rule).toBe('1.4x');
  });

  it('applies a FIXED date premium', () => {
    const r = calculatePrice(input({ lines: [line({ premiumRules: [FESTIVAL] })] }));
    expect(r.premiumTotal).toBe('500.00');
  });
});

describe('premiums applied in combination', () => {
  it('sums every premium against the line base, asserted to the paisa', () => {
    const r = calculatePrice(
      input({ lines: [line({ premiumRules: [FRONT_PAGE, FOUR_COLOUR, FESTIVAL] })] }),
    );
    // 6000 base + 6000 (front page) + 2400 (4-colour) + 500 (festival)
    expect(r.baseAmount).toBe('6000.00');
    expect(r.premiumTotal).toBe('8900.00');
    expect(r.total).toBe('14900.00');
  });

  it('is order-independent — premiums resolve against the base, not each other', () => {
    const forward = calculatePrice(
      input({ lines: [line({ premiumRules: [FRONT_PAGE, FOUR_COLOUR] })] }),
    );
    const reversed = calculatePrice(
      input({ lines: [line({ premiumRules: [FOUR_COLOUR, FRONT_PAGE] })] }),
    );
    expect(forward.total).toBe(reversed.total);
  });

  it('names the rule that produced each premium, for audit', () => {
    const r = calculatePrice(input({ lines: [line({ premiumRules: [PAGE_3] })] }));
    expect(r.lineItems[0]!.premiums[0]).toMatchObject({
      code: 'position:PAGE_3',
      label: 'Page 3',
      rule: '25%',
      amount: '1500.00',
    });
  });
});

// ─── Full formula, discount, fees and tax ───────────────────────────────────

describe('the composite formula (FR-PRC-01)', () => {
  it('computes base + premiums + creative - discount + serviceFee + tax to the paisa', () => {
    const r = calculatePrice(
      input({
        lines: [
          line({
            premiumRules: [FRONT_PAGE, FOUR_COLOUR],
            discountRules: [{ code: 'disc:VOLUME', label: 'Volume', kind: 'PERCENT', value: '5' }],
          }),
        ],
        serviceFeeRules: [
          { code: 'fee:PORTAL', label: 'Portal service fee', kind: 'PERCENT', value: '2' },
        ],
        taxRules: [GST_18],
      }),
    );
    expect(r.baseAmount).toBe('6000.00');
    expect(r.premiumTotal).toBe('8400.00'); // 6000 + 2400
    expect(r.discount).toBe('720.00'); // 5% of 14400
    expect(r.serviceFee).toBe('273.60'); // 2% of 13680
    expect(r.taxableAmount).toBe('13953.60');
    expect(r.tax).toBe('2511.65'); // 18% of 13953.60 = 2511.648 -> half-up
    expect(r.total).toBe('16465.25');
  });

  it('computes tax on the post-discount, post-fee base, not the gross', () => {
    const withDiscount = calculatePrice(
      input({
        lines: [
          line({ discountRules: [{ code: 'd', label: 'D', kind: 'PERCENT', value: '50' }] }),
        ],
        taxRules: [GST_18],
      }),
    );
    // base 6000, discount 3000, taxable 3000, GST 540
    expect(withDiscount.taxableAmount).toBe('3000.00');
    expect(withDiscount.tax).toBe('540.00');
  });

  it('adds the creative fee to the taxable base', () => {
    const r = calculatePrice(input({ creativeFee: '2000.00', taxRules: [GST_18] }));
    expect(r.creativeFee).toBe('2000.00');
    expect(r.taxableAmount).toBe('8000.00');
    expect(r.tax).toBe('1440.00');
    expect(r.total).toBe('9440.00');
  });

  it('itemises a split tax so each component reconciles', () => {
    const r = calculatePrice(
      input({
        taxRules: [
          { code: 'tax:CGST', label: 'CGST @ 9%', kind: 'PERCENT', value: '9' },
          { code: 'tax:SGST', label: 'SGST @ 9%', kind: 'PERCENT', value: '9' },
        ],
      }),
    );
    expect(r.taxRules.map((t) => t.amount)).toEqual(['540.00', '540.00']);
    expect(r.tax).toBe('1080.00');
  });
});

// ─── Multi-publication (FR-PRT-02, US-ADV-01) ───────────────────────────────

describe('multi-publication booking', () => {
  it('totals exactly the sum of its line items', () => {
    const r = calculatePrice(
      input({
        lines: [
          line({ outletId: 'toi-ahd', baseRate: '150.00', premiumRules: [PAGE_3] }),
          line({
            outletId: 'gs-ahd',
            outletName: 'Gujarat Samachar — Ahmedabad',
            baseRate: '92.50',
            params: { widthCm: '8', heightCm: '5' }, // 40 sq.cm
            premiumRules: [FOUR_COLOUR],
          }),
        ],
      }),
    );
    const lineSum = r.lineItems.reduce((acc, li) => acc.plus(new Decimal(li.lineTotal)), new Decimal(0));
    expect(lineSum.toFixed(2)).toBe(r.total);
    // 6000 + 1500 = 7500 ; 3700 + 1480 = 5180 ; total 12680
    expect(r.lineItems[0]!.lineTotal).toBe('7500.00');
    expect(r.lineItems[1]!.lineTotal).toBe('5180.00');
    expect(r.total).toBe('12680.00');
  });

  it('reprices when a publication is removed (US-ADV-01)', () => {
    const two = calculatePrice(
      input({ lines: [line({ outletId: 'a' }), line({ outletId: 'b', baseRate: '100.00' })] }),
    );
    const one = calculatePrice(input({ lines: [line({ outletId: 'a' })] }));
    expect(two.total).toBe('10000.00');
    expect(one.total).toBe('6000.00');
  });
});

// ─── Rounding (I-7) ─────────────────────────────────────────────────────────

describe('rounding', () => {
  it('rounds half-up at the money boundary', () => {
    const r = calculatePrice(
      input({ lines: [line({ baseRate: '0.005', params: { widthCm: '1', heightCm: '1' } })] }),
    );
    expect(r.baseAmount).toBe('0.01');
  });

  it('does not accumulate drift across 20 line items', () => {
    const lines = Array.from({ length: 20 }, (_, i) =>
      line({ outletId: `outlet-${i}`, baseRate: '10.005', params: { widthCm: '1', heightCm: '1' } }),
    );
    const r = calculatePrice(input({ lines }));
    // Each line rounds independently at the defined boundary: 10.005 -> 10.01.
    expect(r.lineItems).toHaveLength(20);
    expect(r.total).toBe('200.20');
    const lineSum = r.lineItems.reduce((acc, li) => acc.plus(new Decimal(li.lineTotal)), new Decimal(0));
    expect(lineSum.toFixed(2)).toBe(r.total);
  });
});

// ─── Rate card immutability (I-4, US-ADM-02) ────────────────────────────────

describe('rate card versioning', () => {
  it('reprices identically under v1 after the master is revised to v2', () => {
    // The engine is pure: the caller supplies the rate card that was locked onto
    // the booking. Revising the master cannot retroactively change this result.
    const v1 = calculatePrice(
      input({ lines: [line({ rateCardId: 'rc-v1', premiumRules: [FRONT_PAGE] })] }),
    );
    const v2Premium: RateRule = { ...FRONT_PAGE, value: '120' };
    const v2 = calculatePrice(
      input({
        lines: [line({ rateCardId: 'rc-v2', baseRate: '180.00', premiumRules: [v2Premium] })],
      }),
    );
    expect(v1.total).toBe('12000.00'); // 6000 + 100%
    expect(v2.total).toBe('15840.00'); // 7200 + 120%
    // Re-running the v1 inputs still yields the v1 answer.
    expect(
      calculatePrice(input({ lines: [line({ rateCardId: 'rc-v1', premiumRules: [FRONT_PAGE] })] }))
        .total,
    ).toBe(v1.total);
  });
});

// ─── Determinism and the reconciliation property ────────────────────────────

describe('determinism and reconciliation', () => {
  it('produces byte-identical output for identical input', () => {
    const build = () =>
      calculatePrice(
        input({
          lines: [line({ premiumRules: [FRONT_PAGE, FOUR_COLOUR] })],
          creativeFee: '1500',
          taxRules: [GST_18],
        }),
      );
    expect(JSON.stringify(build())).toBe(JSON.stringify(build()));
  });

  it('holds total == base + premiums + creative - discount + serviceFee + tax for any valid input', () => {
    // Deterministic pseudo-random sweep — no Math.random, so a failure reproduces.
    let seed = 42;
    const next = (max: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % max;
    };

    for (let i = 0; i < 300; i++) {
      const lines = Array.from({ length: 1 + next(5) }, (_, n) =>
        line({
          outletId: `o-${n}`,
          baseRate: `${next(5000)}.${String(next(100)).padStart(2, '0')}`,
          params: { widthCm: `${1 + next(30)}`, heightCm: `${1 + next(50)}` },
          premiumRules: [{ ...PAGE_3, value: `${next(150)}` }],
          discountRules: [{ ...PAGE_3, code: 'd', value: `${next(30)}` }],
        }),
      );
      const r = calculatePrice(
        input({
          lines,
          creativeFee: `${next(5000)}`,
          serviceFeeRules: [{ code: 'f', label: 'Fee', kind: 'PERCENT', value: `${next(10)}` }],
          taxRules: [{ ...GST_18, value: `${next(30)}` }],
        }),
      );

      const expected = new Decimal(r.baseAmount)
        .plus(r.premiumTotal)
        .plus(r.creativeFee)
        .minus(r.discount)
        .plus(r.serviceFee)
        .plus(r.tax);
      expect(expected.toFixed(2)).toBe(r.total);

      const lineSum = r.lineItems.reduce(
        (acc, li) => acc.plus(new Decimal(li.lineTotal)),
        new Decimal(0),
      );
      expect(lineSum.toFixed(2)).toBe(
        new Decimal(r.baseAmount).plus(r.premiumTotal).minus(r.discount).toFixed(2),
      );
    }
  });
});

// ─── Input validation and failure modes ─────────────────────────────────────

describe('input validation', () => {
  it('rejects a JS number for money, which has already lost precision', () => {
    expect(() => toDecimal(1.1 as unknown as string, 'amount')).toThrow(MoneyError);
  });

  it('rejects a JS number for a medium parameter', () => {
    expect(() =>
      calculatePrice(input({ lines: [line({ params: { widthCm: 10, heightCm: '4' } })] })),
    ).toThrow(PricingInputError);
  });

  it('rejects an empty booking', () => {
    expect(() => calculatePrice(input({ lines: [] }))).toThrow(PricingInputError);
  });

  it('rejects a missing currency', () => {
    expect(() => calculatePrice(input({ currency: '  ' }))).toThrow(/currency is required/);
  });

  it('rejects a missing or non-positive dimension', () => {
    expect(() =>
      calculatePrice(input({ lines: [line({ params: { heightCm: '4' } })] })),
    ).toThrow(/requires parameter "widthCm"/);
    expect(() =>
      calculatePrice(input({ lines: [line({ params: { widthCm: '0', heightCm: '4' } })] })),
    ).toThrow(/greater than zero/);
  });

  it('rejects a negative base rate and a negative creative fee', () => {
    expect(() => calculatePrice(input({ lines: [line({ baseRate: '-1' })] }))).toThrow(
      /must not be negative/,
    );
    expect(() => calculatePrice(input({ creativeFee: '-1' }))).toThrow(/must not be negative/);
  });

  it('rejects a discount that would drive a line negative', () => {
    expect(() =>
      calculatePrice(
        input({
          lines: [line({ discountRules: [{ code: 'd', label: 'D', kind: 'PERCENT', value: '101' }] })],
        }),
      ),
    ).toThrow(/exceeds its subtotal/);
  });

  it('rejects an empty or non-finite money string', () => {
    expect(() => toDecimal('', 'x')).toThrow(MoneyError);
    expect(() => toDecimal('Infinity', 'x')).toThrow(MoneyError);
  });

  it('fails loudly on an unregistered medium rather than pricing it at zero', () => {
    expect(() => calculatePrice(input({ medium: 'OOH' as never }))).toThrow(
      /No pricing strategy registered/,
    );
  });

  it('fails loudly on an unknown rule kind rather than pricing at zero', () => {
    const bogus = { code: 'x', label: 'X', kind: 'BOGUS', value: '1' } as unknown as RateRule;
    expect(() => applyRule(bogus, new Decimal(100))).toThrow(PricingRuleError);
    expect(() => describeRule(bogus)).toThrow(PricingRuleError);
  });
});

describe('helpers', () => {
  it('formats to fixed money scale', () => {
    expect(format(new Decimal('10'))).toBe('10.00');
    expect(format(new Decimal('10.005'))).toBe('10.01');
  });

  it('passes a Decimal through toDecimal unchanged', () => {
    const d = new Decimal('5');
    expect(toDecimal(d)).toBe(d);
  });

  it('exports the reconciliation error type for callers to catch', () => {
    expect(new PricingReconciliationError('x')).toBeInstanceOf(Error);
  });
});

describe('reconciliation guard', () => {
  const parts = {
    baseAmount: new Decimal('100'),
    premiumTotal: new Decimal('20'),
    creativeFee: new Decimal('10'),
    discount: new Decimal('5'),
    serviceFee: new Decimal('2'),
    tax: new Decimal('9'),
  };

  it('accepts a total that reconciles', () => {
    // 100 + 20 + 10 - 5 + 2 + 9 = 136
    expect(() => assertReconciles({ ...parts, total: new Decimal('136') })).not.toThrow();
  });

  it('refuses a total that does not reconcile, rather than shipping the discrepancy', () => {
    expect(() => assertReconciles({ ...parts, total: new Decimal('136.01') })).toThrow(
      PricingReconciliationError,
    );
  });
});


// ─── Phase 2 media (BRD §14) ────────────────────────────────────────────────

describe('per-medium strategies', () => {
  it('registers all four media the SRS defines', () => {
    expect(registeredMedia().sort()).toEqual(['DIGITAL', 'PRINT', 'RADIO', 'TV']);
  });

  it('prices TV as rate x duration x spots, with the time band as its own premium', () => {
    const primeTime: RateRule = {
      code: 'timeband:PRIME',
      label: 'Prime time',
      kind: 'MULTIPLIER',
      value: '1.5',
    };
    const r = calculatePrice({
      currency: 'INR',
      medium: 'TV',
      lines: [
        {
          outletId: 'ch-1',
          outletName: 'Star Plus',
          rateCardId: 'rc-tv',
          baseRate: '2000.00', // per second
          params: { durationSeconds: '30', spots: '4' },
          premiumRules: [primeTime],
        },
      ],
    });
    // 2000 x (30 x 4 = 120s) = 240000 base; Prime 1.5x adds 50% = 120000
    expect(r.baseAmount).toBe('240000.00');
    expect(r.premiumTotal).toBe('120000.00');
    expect(r.total).toBe('360000.00');
    expect(r.lineItems[0]!.quantity).toBe('120 seconds');
  });

  it('prices Radio as spot rate x spots, with add-ons as fixed rules (FR-RAD-02)', () => {
    const rjMention: RateRule = {
      code: 'addon:RJ_MENTION',
      label: 'RJ mention',
      kind: 'FIXED',
      value: '5000',
    };
    const r = calculatePrice({
      currency: 'INR',
      medium: 'RADIO',
      lines: [
        {
          outletId: 'st-1',
          outletName: 'Radio Mirchi Ahmedabad',
          rateCardId: 'rc-radio',
          baseRate: '1200.00',
          params: { spots: '25' },
          premiumRules: [rjMention],
        },
      ],
    });
    expect(r.baseAmount).toBe('30000.00');
    expect(r.premiumTotal).toBe('5000.00');
    expect(r.total).toBe('35000.00');
  });

  it('divides CPM impressions by 1000 so the rate card stays a per-unit figure', () => {
    const r = calculatePrice({
      currency: 'INR',
      medium: 'DIGITAL',
      lines: [
        {
          outletId: 'dp-1',
          outletName: 'News Portal — Homepage',
          rateCardId: 'rc-dig',
          baseRate: '250.00', // per 1,000 impressions
          params: { pricingModel: 'CPM', quantity: '500000' },
        },
      ],
    });
    // 500,000 impressions / 1000 = 500 units x 250 = 125,000
    expect(r.baseAmount).toBe('125000.00');
    expect(r.lineItems[0]!.quantity).toBe('500 units');
  });

  it.each(['CPC', 'CPV', 'CPA', 'FIXED_DURATION', 'FIXED_PLACEMENT'])(
    'prices the %s model at face quantity',
    (pricingModel) => {
      const r = calculatePrice({
        currency: 'INR',
        medium: 'DIGITAL',
        lines: [
          {
            outletId: 'dp-1',
            outletName: 'Portal',
            rateCardId: 'rc-dig',
            baseRate: '10.00',
            params: { pricingModel, quantity: '2500' },
          },
        ],
      });
      expect(r.baseAmount).toBe('25000.00');
    },
  );

  it('rejects an unknown digital pricing model', () => {
    expect(() =>
      calculatePrice({
        currency: 'INR',
        medium: 'DIGITAL',
        lines: [
          {
            outletId: 'x',
            outletName: 'x',
            rateCardId: 'x',
            baseRate: '1',
            params: { pricingModel: 'CPX', quantity: '1' },
          },
        ],
      }),
    ).toThrow(/Unsupported digital pricing model/);
  });

  it('requires the parameters each medium actually needs', () => {
    expect(() =>
      calculatePrice({
        currency: 'INR',
        medium: 'TV',
        lines: [
          { outletId: 'x', outletName: 'x', rateCardId: 'x', baseRate: '1', params: { spots: '2' } },
        ],
      }),
    ).toThrow(/requires parameter "durationSeconds"/);
  });

  it('keeps Print unchanged — adding a medium must not touch its code path', () => {
    const r = calculatePrice(input());
    expect(r.total).toBe('6000.00');
  });
});
