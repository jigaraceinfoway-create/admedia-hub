import type { MediaType } from '@app/types';
import { Decimal, toDecimal } from './money';

export class PricingInputError extends Error {}

/**
 * Per-medium logic lives behind this one interface. Adding Radio must not touch
 * Print's code path (AGENTS.md §3.6) — it registers another strategy here.
 *
 * A strategy's only job is turning medium-specific parameters into a billable
 * quantity. Everything downstream (premiums, discounts, fees, tax) is shared,
 * which is what keeps one workflow engine driving every medium (BRD §13).
 */
export interface MediumStrategy {
  readonly medium: MediaType;
  /** Unit the base rate is quoted in, for the breakdown. */
  readonly unit: string;
  /** Compute billable quantity. Must be pure and deterministic. */
  quantity(params: Record<string, unknown>): Decimal;
}

function requireString(params: Record<string, unknown>, key: string, medium: string): string {
  const raw = params[key];
  if (typeof raw === 'number') {
    throw new PricingInputError(
      `${medium} parameter "${key}" must be a decimal string, not a number — precision is lost before the engine sees it (I-7)`,
    );
  }
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new PricingInputError(`${medium} booking requires parameter "${key}"`);
  }
  return raw;
}

function requirePositive(value: Decimal, key: string, medium: string): Decimal {
  if (!value.isFinite() || value.lessThanOrEqualTo(0)) {
    throw new PricingInputError(`${medium} parameter "${key}" must be greater than zero`);
  }
  return value;
}

/**
 * Print: billable quantity is area in sq.cm, from width x height (FR-PRT-03).
 * Area is NOT rounded to money scale — it is a measurement, and rounding it here
 * would distort the base amount before the single rounding boundary.
 */
export const printStrategy: MediumStrategy = {
  medium: 'PRINT',
  unit: 'sq.cm',
  quantity(params) {
    const width = requirePositive(
      toDecimal(requireString(params, 'widthCm', 'Print'), 'widthCm'),
      'widthCm',
      'Print',
    );
    const height = requirePositive(
      toDecimal(requireString(params, 'heightCm', 'Print'), 'heightCm'),
      'heightCm',
      'Print',
    );
    return width.times(height);
  },
};


/**
 * TV: billable quantity is total seconds — duration x spots (FR-TV-01).
 * The time-band multiplier is a premium rule, not part of the quantity, so it
 * shows up as its own line in the breakdown (FR-TV-02).
 */
export const tvStrategy: MediumStrategy = {
  medium: 'TV',
  unit: 'seconds',
  quantity(params) {
    const duration = requirePositive(
      toDecimal(requireString(params, 'durationSeconds', 'TV'), 'durationSeconds'),
      'durationSeconds',
      'TV',
    );
    const spots = requirePositive(
      toDecimal(requireString(params, 'spots', 'TV'), 'spots'),
      'spots',
      'TV',
    );
    return duration.times(spots);
  },
};

/** Radio: spot rate x number of spots (FR-RAD-01). Add-ons price as FIXED rules. */
export const radioStrategy: MediumStrategy = {
  medium: 'RADIO',
  unit: 'spots',
  quantity(params) {
    return requirePositive(
      toDecimal(requireString(params, 'spots', 'Radio'), 'spots'),
      'spots',
      'Radio',
    );
  },
};

/**
 * Digital: quantity depends on the pricing model (FR-DIG-02).
 *
 * CPM is quoted per thousand impressions, so the billable quantity is
 * impressions / 1000 — doing that here keeps the rate card's baseRate a
 * straight "per unit" figure for every model.
 */
export const digitalStrategy: MediumStrategy = {
  medium: 'DIGITAL',
  unit: 'units',
  quantity(params) {
    const model = requireString(params, 'pricingModel', 'Digital');
    const quantity = requirePositive(
      toDecimal(requireString(params, 'quantity', 'Digital'), 'quantity'),
      'quantity',
      'Digital',
    );
    switch (model) {
      case 'CPM':
        return quantity.dividedBy(1000);
      case 'CPC':
      case 'CPV':
      case 'CPA':
      case 'FIXED_DURATION':
      case 'FIXED_PLACEMENT':
        return quantity;
      default:
        throw new PricingInputError(
          `Unsupported digital pricing model "${model}" — expected CPM, CPC, CPV, CPA, FIXED_DURATION or FIXED_PLACEMENT`,
        );
    }
  },
};

const REGISTRY = new Map<MediaType, MediumStrategy>([
  [printStrategy.medium, printStrategy],
  [tvStrategy.medium, tvStrategy],
  [radioStrategy.medium, radioStrategy],
  [digitalStrategy.medium, digitalStrategy],
]);

export function strategyFor(medium: MediaType): MediumStrategy {
  const strategy = REGISTRY.get(medium);
  if (!strategy) {
    // Fails loudly rather than silently pricing an unregistered medium at zero.
    throw new PricingInputError(
      `No pricing strategy registered for medium "${medium}" — registered: ${registeredMedia().join(", ")}`,
    );
  }
  return strategy;
}

export function registeredMedia(): MediaType[] {
  return [...REGISTRY.keys()];
}
