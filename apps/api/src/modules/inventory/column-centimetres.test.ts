import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';
import {
  checkFit,
  columnsSpanned,
  consumedCcm,
  exceedsPage,
  InventoryMathError,
  pageCapacityCcm,
  type PageGeometry,
} from './column-centimetres';

/** Mirrors the seeded placeholder geometry: 8 columns x 4 cm, 50 cm tall. */
const PAGE: PageGeometry = {
  columnsPerPage: 8,
  columnWidthCm: '4',
  pageHeightCm: '50',
};

describe('page capacity', () => {
  it('is columns x page height', () => {
    // 8 columns x 50 cm = 400 ccm
    expect(pageCapacityCcm(PAGE).toFixed(2)).toBe('400.00');
  });

  it('rejects nonsensical geometry rather than producing zero capacity', () => {
    expect(() => pageCapacityCcm({ ...PAGE, columnsPerPage: 0 })).toThrow(InventoryMathError);
    expect(() => pageCapacityCcm({ ...PAGE, columnsPerPage: 2.5 })).toThrow(InventoryMathError);
    expect(() => pageCapacityCcm({ ...PAGE, pageHeightCm: '0' })).toThrow(InventoryMathError);
  });
});

describe('space consumed by an ad', () => {
  it('charges whole columns, rounding a partial column up', () => {
    // 9 cm on a 4 cm grid spans 3 columns (not 2.25) — the remainder of the
    // third column cannot be sold to anyone else.
    expect(consumedCcm('9', '10', PAGE).toFixed(2)).toBe('30.00');
    expect(columnsSpanned('9', PAGE)).toBe(3);
  });

  it('does not round up when the width lands exactly on a column boundary', () => {
    expect(columnsSpanned('8', PAGE)).toBe(2);
    expect(consumedCcm('8', '10', PAGE).toFixed(2)).toBe('20.00');
  });

  it('treats height as continuous — fractional depth is genuinely sold', () => {
    expect(consumedCcm('4', '10.5', PAGE).toFixed(2)).toBe('10.50');
  });

  it('a full page consumes exactly the page capacity', () => {
    // 8 columns x 4 cm = 32 cm wide, full 50 cm depth.
    const full = consumedCcm('32', '50', PAGE);
    expect(full.toFixed(2)).toBe(pageCapacityCcm(PAGE).toFixed(2));
  });

  it.each([
    ['zero width', '0', '10'],
    ['negative width', '-5', '10'],
    ['zero height', '10', '0'],
  ])('rejects %s', (_label, w, h) => {
    expect(() => consumedCcm(w, h, PAGE)).toThrow(InventoryMathError);
  });
});

describe('fit against remaining space', () => {
  const capacity = new Decimal('400');

  it('fits when the ad is smaller than what is left', () => {
    const r = checkFit(new Decimal('30'), capacity, new Decimal('100'));
    expect(r.fits).toBe(true);
    expect(r.remainingCcm).toBe('300.00');
    expect(r.shortfallCcm).toBeUndefined();
  });

  it('fits exactly when the ad takes the last of the space', () => {
    const r = checkFit(new Decimal('300'), capacity, new Decimal('100'));
    expect(r.fits).toBe(true);
    expect(r.remainingCcm).toBe('300.00');
  });

  it('does not fit by one ccm, and reports the shortfall', () => {
    const r = checkFit(new Decimal('301'), capacity, new Decimal('100'));
    expect(r.fits).toBe(false);
    expect(r.shortfallCcm).toBe('1.00');
  });

  it('leaves nothing after a full page is booked', () => {
    const r = checkFit(new Decimal('0.01'), capacity, capacity);
    expect(r.fits).toBe(false);
    expect(r.remainingCcm).toBe('0.00');
  });
});

describe('ads that can never be placed', () => {
  it('rejects an ad wider than the page', () => {
    // 9 columns needed on an 8-column page.
    expect(exceedsPage('33', '10', PAGE)).toMatch(/spans 9 columns but the page has only 8/);
  });

  it('rejects an ad taller than the page', () => {
    expect(exceedsPage('8', '60', PAGE)).toMatch(/exceeds the page height/);
  });

  it('accepts an ad that exactly fills the page', () => {
    expect(exceedsPage('32', '50', PAGE)).toBeNull();
  });

  it('distinguishes "never placeable" from "no space today"', () => {
    // A normal ad is placeable even when today happens to be sold out — the
    // caller must not conflate the two, or it would tell the advertiser to try
    // another date when no date could ever work.
    expect(exceedsPage('8', '10', PAGE)).toBeNull();
    expect(checkFit(new Decimal('20'), new Decimal('400'), new Decimal('400')).fits).toBe(false);
  });
});
