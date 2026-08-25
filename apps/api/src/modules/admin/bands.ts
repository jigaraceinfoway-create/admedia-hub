import { Decimal } from 'decimal.js';

Decimal.set({ precision: 34, rounding: Decimal.ROUND_HALF_UP });

/**
 * Banded master data — approval tiers, cancellation charges, commission slabs.
 *
 * All three share one shape: an ordered set of `[min, max)` ranges that a value
 * falls into. All three are also read by a lookup that takes the FIRST matching
 * band, which means a gap or an overlap does not fail loudly — it silently
 * routes a discount to the wrong approver, or charges the wrong cancellation
 * percentage. That is a money defect with no error message, so the set is
 * validated as a whole before it is ever written.
 *
 * Pure and stateless, for the same reason the pricing engine is: this is the
 * arithmetic that decides who signs off and what gets charged.
 */

export interface Band {
  /** Inclusive lower bound, decimal string. */
  readonly min: string;
  /** Exclusive upper bound, decimal string. `null` means unbounded. */
  readonly max: string | null;
}

export interface BandProblem {
  /** Index into the caller's array, so the UI can point at the offending row. */
  readonly index: number;
  readonly message: string;
}

export interface BandRules {
  /** Lowest value the set must start at. Defaults to 0. */
  readonly floor?: string;
  /** What one band is called, for readable messages: "tier", "band", "slab". */
  readonly noun?: string;
}

/**
 * Every problem with a band set, not just the first — an admin fixing one gap
 * only to be told about the next one is a bad way to spend an afternoon.
 *
 * The set must tile its whole range: start at the floor, each band's upper
 * bound exactly meeting the next band's lower bound, and one unbounded band at
 * the top so no value can fall off the end.
 */
export function validateBands(bands: Band[], rules: BandRules = {}): BandProblem[] {
  const noun = rules.noun ?? 'band';
  const floor = new Decimal(rules.floor ?? '0');
  const problems: BandProblem[] = [];

  if (bands.length === 0) {
    return [{ index: 0, message: `At least one ${noun} is required.` }];
  }

  // Sort a copy, but report against the caller's original positions so the
  // messages line up with the rows on screen.
  const ordered = bands
    .map((band, index) => ({ band, index }))
    .sort((a, b) => new Decimal(a.band.min).comparedTo(new Decimal(b.band.min)));

  for (const { band, index } of ordered) {
    const min = new Decimal(band.min);
    if (min.lessThan(floor)) {
      problems.push({
        index,
        message: `Lower bound ${band.min} is below the minimum of ${floor.toString()}.`,
      });
    }
    if (band.max !== null && new Decimal(band.max).lessThanOrEqualTo(min)) {
      problems.push({
        index,
        message: `Upper bound ${band.max} must be greater than the lower bound ${band.min}.`,
      });
    }
  }

  // Walk the sorted set once, comparing each entry with the one before it, so
  // the checks read in the same order an admin would read the rows.
  let previous: { band: Band; index: number } | null = null;
  for (const entry of ordered) {
    if (previous === null) {
      if (!new Decimal(entry.band.min).equals(floor)) {
        problems.push({
          index: entry.index,
          message: `The lowest ${noun} must start at ${floor.toString()}, not ${entry.band.min}.`,
        });
      }
      previous = entry;
      continue;
    }

    if (previous.band.max === null) {
      problems.push({
        index: previous.index,
        message: `Only the highest ${noun} may be unbounded; this one has ${entry.band.min} above it.`,
      });
    } else {
      const previousMax = new Decimal(previous.band.max);
      const currentMin = new Decimal(entry.band.min);
      if (previousMax.lessThan(currentMin)) {
        problems.push({
          index: previous.index,
          message: `Gap: nothing covers ${previous.band.max} up to ${entry.band.min}.`,
        });
      } else if (previousMax.greaterThan(currentMin)) {
        problems.push({
          index: previous.index,
          message: `Overlap: this ${noun} runs to ${previous.band.max} but the next starts at ${entry.band.min}.`,
        });
      }
    }
    previous = entry;
  }

  // `previous` is the highest band; the empty case returned earlier.
  if (previous !== null && previous.band.max !== null) {
    problems.push({
      index: previous.index,
      message: `The highest ${noun} must be unbounded, or values above ${previous.band.max} match nothing.`,
    });
  }

  return problems;
}

/** Percentages that are not percentages are the other common typo. */
export function validatePercentages(
  values: { percentage: string }[],
  max = '100',
): BandProblem[] {
  const ceiling = new Decimal(max);
  const problems: BandProblem[] = [];
  values.forEach((row, index) => {
    const pct = new Decimal(row.percentage);
    if (pct.isNegative()) {
      problems.push({ index, message: `Percentage ${row.percentage} cannot be negative.` });
    } else if (pct.greaterThan(ceiling)) {
      problems.push({
        index,
        message: `Percentage ${row.percentage} is above ${max}% — almost certainly a typo.`,
      });
    }
  });
  return problems;
}
