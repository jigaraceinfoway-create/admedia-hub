import { Decimal } from 'decimal.js';

Decimal.set({ precision: 34, rounding: Decimal.ROUND_HALF_UP });

/**
 * Column-centimetre arithmetic — the trading unit for Indian print.
 *
 * One column-centimetre (ccm) is one column wide by one centimetre tall. An ad
 * is sold by the space it occupies on the page, not by its literal area: an ad
 * 9 cm wide on a 4 cm column grid occupies three whole columns, because the
 * publication cannot sell the 3 cm remainder of the third column to anyone else.
 *
 * Pure, so the rounding rule that decides how much space is actually consumed
 * is exhaustively testable.
 */

export class InventoryMathError extends Error {}

export interface PageGeometry {
  readonly columnsPerPage: number;
  readonly columnWidthCm: string;
  readonly pageHeightCm: string;
}

/**
 * Run-of-paper draws on a shared pool across the inside pages rather than one
 * physical page.
 *
 * SRS GAP: the specification never says how much run-of-paper space an edition
 * carries. This multiplier is a labelled placeholder. It lives here rather than
 * in a service because both booking and the admin capacity recompute need it,
 * and two copies would eventually disagree.
 */
export const ANY_PAGE_CAPACITY_MULTIPLIER = 12;

/** Saleable space for one position on one date. */
export function capacityForPosition(position: string, geometry: PageGeometry): Decimal {
  const page = pageCapacityCcm(geometry);
  return position === 'ANY_PAGE' ? page.times(ANY_PAGE_CAPACITY_MULTIPLIER) : page;
}

/** Total saleable space on one page. */
export function pageCapacityCcm(geometry: PageGeometry): Decimal {
  const { columnsPerPage } = geometry;
  const height = new Decimal(geometry.pageHeightCm);
  if (!Number.isInteger(columnsPerPage) || columnsPerPage <= 0) {
    throw new InventoryMathError('columnsPerPage must be a positive whole number');
  }
  if (height.lessThanOrEqualTo(0)) throw new InventoryMathError('pageHeightCm must be positive');
  return new Decimal(columnsPerPage).times(height).toDecimalPlaces(2);
}

/**
 * Space an ad consumes.
 *
 * Width rounds UP to whole columns — a partial column is unsellable, so the
 * advertiser pays for it. Height is used as-is: publications do sell fractional
 * centimetres of depth.
 */
export function consumedCcm(
  widthCm: string,
  heightCm: string,
  geometry: PageGeometry,
): Decimal {
  const width = new Decimal(widthCm);
  const height = new Decimal(heightCm);
  const columnWidth = new Decimal(geometry.columnWidthCm);

  if (width.lessThanOrEqualTo(0)) throw new InventoryMathError('widthCm must be positive');
  if (height.lessThanOrEqualTo(0)) throw new InventoryMathError('heightCm must be positive');
  if (columnWidth.lessThanOrEqualTo(0)) {
    throw new InventoryMathError('columnWidthCm must be positive');
  }

  const columns = width.dividedBy(columnWidth).ceil();
  return columns.times(height).toDecimalPlaces(2);
}

/** Whole columns an ad spans, for display and for the Release Order. */
export function columnsSpanned(widthCm: string, geometry: PageGeometry): number {
  const columns = new Decimal(widthCm).dividedBy(new Decimal(geometry.columnWidthCm)).ceil();
  return columns.toNumber();
}

export interface FitResult {
  readonly fits: boolean;
  readonly requiredCcm: string;
  readonly remainingCcm: string;
  /** Present only when it does not fit, for a message the advertiser can act on. */
  readonly shortfallCcm?: string;
}

/** Does an ad fit in what is left, and by how much does it miss? */
export function checkFit(
  requiredCcm: Decimal,
  capacityCcm: Decimal,
  bookedCcm: Decimal,
): FitResult {
  const remaining = capacityCcm.minus(bookedCcm);
  const fits = requiredCcm.lessThanOrEqualTo(remaining);
  return {
    fits,
    requiredCcm: requiredCcm.toFixed(2),
    remainingCcm: remaining.toFixed(2),
    ...(fits ? {} : { shortfallCcm: requiredCcm.minus(remaining).toFixed(2) }),
  };
}

/**
 * Does this ad exceed the page it is aimed at?
 *
 * Distinct from "does not fit today": an ad wider than the page or taller than
 * the page can never be booked, on any date, so the message must differ.
 */
export function exceedsPage(
  widthCm: string,
  heightCm: string,
  geometry: PageGeometry,
): string | null {
  const columns = columnsSpanned(widthCm, geometry);
  if (columns > geometry.columnsPerPage) {
    return `Width spans ${columns} columns but the page has only ${geometry.columnsPerPage}`;
  }
  if (new Decimal(heightCm).greaterThan(new Decimal(geometry.pageHeightCm))) {
    return `Height ${heightCm} cm exceeds the page height of ${geometry.pageHeightCm} cm`;
  }
  return null;
}
