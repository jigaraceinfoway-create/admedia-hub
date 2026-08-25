import { describe, expect, it } from 'vitest';
import { validateBands, validatePercentages, type Band } from './bands';

/**
 * Banded master data (FR-APR-03, FR-CAN-01, FR-COM-01).
 *
 * The whole point of this module is that a bad band set fails HERE, loudly,
 * rather than at lookup time where it just quietly picks the wrong tier.
 */
describe('validateBands', () => {
  const band = (min: string, max: string | null): Band => ({ min, max });

  /** The seeded discount approval tiers: 0-5 Sales, 5-10 Business Head, 10+ Owner. */
  const valid = [band('0', '5'), band('5', '10'), band('10', null)];

  describe('a well-formed set', () => {
    it('accepts contiguous bands ending in an unbounded one', () => {
      expect(validateBands(valid)).toEqual([]);
    });

    it('accepts a single unbounded band', () => {
      expect(validateBands([band('0', null)])).toEqual([]);
    });

    it('accepts bands supplied out of order', () => {
      // The admin UI lets rows be added in any order; only the ranges matter.
      expect(validateBands([band('10', null), band('0', '5'), band('5', '10')])).toEqual([]);
    });

    it('accepts decimal boundaries without drift', () => {
      expect(validateBands([band('0', '4.99'), band('4.99', '9.995'), band('9.995', null)])).toEqual([]);
    });
  });

  describe('gaps', () => {
    it('rejects a gap between two bands', () => {
      const problems = validateBands([band('0', '5'), band('7', null)]);
      expect(problems).toHaveLength(1);
      expect(problems[0].message).toMatch(/Gap: nothing covers 5 up to 7/);
    });

    it('names the row the gap starts at, using the caller ordering', () => {
      // Sorted position 0 is the caller's index 1 here.
      const problems = validateBands([band('7', null), band('0', '5')]);
      expect(problems[0].index).toBe(1);
    });

    it('rejects a set that does not start at the floor', () => {
      const problems = validateBands([band('2', '5'), band('5', null)]);
      expect(problems.some((p) => /must start at 0, not 2/.test(p.message))).toBe(true);
    });
  });

  describe('overlaps', () => {
    it('rejects two bands covering the same value', () => {
      const problems = validateBands([band('0', '6'), band('5', null)]);
      expect(problems[0].message).toMatch(/Overlap: this band runs to 6 but the next starts at 5/);
    });

    it('rejects an unbounded band that is not the highest', () => {
      const problems = validateBands([band('0', null), band('5', null)]);
      expect(problems.some((p) => /Only the highest band may be unbounded/.test(p.message))).toBe(true);
    });
  });

  describe('open top', () => {
    it('rejects a set whose highest band is bounded', () => {
      // Without this, a 50% discount matches no tier and needs no approval.
      const problems = validateBands([band('0', '5'), band('5', '10')]);
      expect(problems).toHaveLength(1);
      expect(problems[0].message).toMatch(/must be unbounded, or values above 10 match nothing/);
    });
  });

  describe('malformed individual bands', () => {
    it('rejects an upper bound at or below the lower bound', () => {
      const problems = validateBands([band('0', '5'), band('5', '5'), band('5', null)]);
      expect(problems.some((p) => /must be greater than the lower bound/.test(p.message))).toBe(true);
    });

    it('rejects a negative lower bound', () => {
      const problems = validateBands([band('-1', '5'), band('5', null)]);
      expect(problems.some((p) => /below the minimum of 0/.test(p.message))).toBe(true);
    });

    it('rejects an empty set', () => {
      expect(validateBands([])).toEqual([{ index: 0, message: 'At least one band is required.' }]);
    });
  });

  describe('reporting', () => {
    it('reports every problem, not just the first', () => {
      // Two gaps: an admin fixing one at a time would need three round trips.
      const problems = validateBands([band('0', '5'), band('7', '10'), band('12', null)]);
      expect(problems).toHaveLength(2);
    });

    it('uses the caller-supplied noun in messages', () => {
      const problems = validateBands([band('0', '5')], { noun: 'slab' });
      expect(problems[0].message).toMatch(/The highest slab must be unbounded/);
    });

    it('honours a non-zero floor', () => {
      expect(validateBands([band('1', null)], { floor: '1' })).toEqual([]);
    });
  });
});

describe('validatePercentages', () => {
  it('accepts 0 through 100', () => {
    expect(validatePercentages([{ percentage: '0' }, { percentage: '100' }])).toEqual([]);
  });

  it('rejects a negative percentage', () => {
    expect(validatePercentages([{ percentage: '-5' }])[0].message).toMatch(/cannot be negative/);
  });

  it('rejects a percentage above 100', () => {
    // 2500 instead of 25.00 is the classic paste error.
    expect(validatePercentages([{ percentage: '2500' }])[0].message).toMatch(/above 100%/);
  });

  it('points at the offending row', () => {
    const problems = validatePercentages([{ percentage: '10' }, { percentage: '900' }]);
    expect(problems).toHaveLength(1);
    expect(problems[0].index).toBe(1);
  });

  it('honours a caller-supplied ceiling', () => {
    // Commission above 100% of the booking would mean paying to sell.
    expect(validatePercentages([{ percentage: '60' }], '50')[0].message).toMatch(/above 50%/);
  });
});
