import { describe, expect, it } from 'vitest';
import { findBandProblems, type BandRow } from './bands';

/**
 * The client-side band check exists only so an admin sees a gap while looking
 * at the rows that caused it. It has to agree with the server, or the form
 * either blocks a save the server would accept, or allows one it will reject.
 *
 * These cases mirror apps/api/src/modules/admin/bands.test.ts deliberately.
 */
describe('findBandProblems', () => {
  const row = (min: string, max: string | null): BandRow => ({ min, max, value: '0' });

  it('accepts a contiguous set with an open top', () => {
    expect(findBandProblems([row('0', '5'), row('5', '10'), row('10', null)])).toEqual([]);
  });

  it('accepts rows entered out of order', () => {
    expect(findBandProblems([row('10', null), row('0', '5'), row('5', '10')])).toEqual([]);
  });

  it('reports a gap against the row it starts at', () => {
    const problems = findBandProblems([row('0', '5'), row('7', null)]);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.index).toBe(0);
    expect(problems[0]?.message).toMatch(/Gap: nothing covers 5 to 7/);
  });

  it('reports an overlap', () => {
    expect(findBandProblems([row('0', '6'), row('5', null)])[0]?.message).toMatch(/Overlap/);
  });

  it('requires the set to start at zero', () => {
    const problems = findBandProblems([row('2', '5'), row('5', null)]);
    expect(problems.some((p) => /must start at 0/.test(p.message))).toBe(true);
  });

  it('requires an open top, or high values match nothing', () => {
    const problems = findBandProblems([row('0', '5'), row('5', '10')]);
    expect(problems[0]?.message).toMatch(/must be open-ended/);
  });

  it('treats a blank upper bound as open-ended, since that is what the input produces', () => {
    expect(findBandProblems([{ min: '0', max: '', value: '0' }])).toEqual([]);
  });

  it('rejects an empty set', () => {
    expect(findBandProblems([], 'tier')).toEqual([
      { index: 0, message: 'At least one tier is required.' },
    ]);
  });

  it('uses the caller noun so slabs and tiers read correctly', () => {
    expect(findBandProblems([row('0', '5')], 'slab')[0]?.message).toMatch(/highest slab/);
  });

  it('reports every problem rather than stopping at the first', () => {
    expect(findBandProblems([row('0', '5'), row('7', '10'), row('12', null)])).toHaveLength(2);
  });
});
