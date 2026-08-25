import { Decimal } from 'decimal.js';

/**
 * Money handling for the whole platform (I-7).
 *
 * Every monetary value is a Decimal. Rounding is explicit, half-up, and happens
 * only at the boundaries named in `roundMoney` callers — never implicitly, and
 * never via a JS number.
 */

// Half-up matches the rounding the SRS pricing examples assume. 34 significant
// digits leaves ample headroom above DECIMAL(14,2) for intermediate products.
Decimal.set({ precision: 34, rounding: Decimal.ROUND_HALF_UP });

export { Decimal };

/** Scale used by DECIMAL(14,2) in Postgres. */
export const MONEY_SCALE = 2;

export class MoneyError extends Error {}

/**
 * Parse a money input. Accepts strings and Decimals only — passing a JS number
 * is a programming error, because the float has already lost precision by the
 * time this function sees it.
 */
export function toDecimal(value: string | Decimal, field = 'value'): Decimal {
  if (value instanceof Decimal) return value;
  if (typeof value !== 'string') {
    throw new MoneyError(
      `${field} must be a decimal string, not ${typeof value} — money is never a JS number (I-7)`,
    );
  }
  const trimmed = value.trim();
  if (trimmed === '') throw new MoneyError(`${field} must not be empty`);
  const parsed = new Decimal(trimmed);
  if (!parsed.isFinite()) throw new MoneyError(`${field} must be a finite decimal, got "${value}"`);
  return parsed;
}

/** Round to money scale, half-up. The only place rounding is allowed to happen. */
export function roundMoney(value: Decimal): Decimal {
  return value.toDecimalPlaces(MONEY_SCALE, Decimal.ROUND_HALF_UP);
}

/** Render for the wire: always fixed scale, so "10" serialises as "10.00". */
export function format(value: Decimal): string {
  return roundMoney(value).toFixed(MONEY_SCALE);
}

export const ZERO = new Decimal(0);
