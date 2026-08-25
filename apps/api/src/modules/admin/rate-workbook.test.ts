import { describe, expect, it } from 'vitest';
import {
  editionKey,
  parseRateWorkbook,
  type CellValue,
  type SheetGrid,
  type WorkbookInput,
} from './rate-workbook';

/**
 * The rate-card spreadsheet grammar (FR-PRC-04).
 *
 * A publisher's sheet is the least controlled input this system takes: numbers
 * arrive as text, dates arrive in four formats, and a mis-read decimal is a
 * money defect with no error message. Every case here is one of those.
 */
describe('parseRateWorkbook', () => {
  const RATES_HEADER = [
    'publication',
    'edition',
    'city',
    'effective_from',
    'published_rate',
    'procurement_rate',
    'selling_rate',
  ];
  const RULES_HEADER = ['publication', 'edition', 'city', 'code', 'label', 'category', 'kind', 'value'];

  const grid = (rows: CellValue[][]): SheetGrid => ({ rows });

  const rateRow = (over: Partial<Record<string, CellValue>> = {}): CellValue[] => [
    over.publication ?? 'Times of India',
    over.edition ?? 'Mumbai',
    over.city ?? 'Mumbai',
    over.effective_from ?? '2027-01-01',
    over.published_rate ?? '500',
    over.procurement_rate ?? '350',
    over.selling_rate ?? '500',
  ];

  const workbook = (rates: CellValue[][], rules?: CellValue[][]): WorkbookInput => ({
    rates: grid([RATES_HEADER, ...rates]),
    rules: rules ? grid([RULES_HEADER, ...rules]) : null,
  });

  describe('a well-formed sheet', () => {
    it('reads one row per edition', () => {
      const { rows, problems } = parseRateWorkbook(workbook([rateRow()]));
      expect(problems).toEqual([]);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        sheetRow: 2,
        publication: 'Times of India',
        effectiveFrom: '2027-01-01',
        sellingRate: '500.00',
      });
    });

    it('skips blank rows without reporting them', () => {
      const { rows, problems } = parseRateWorkbook(
        workbook([rateRow(), ['', '', '', '', '', '', ''], rateRow({ edition: 'Pune', city: 'Pune' })]),
      );
      expect(problems).toEqual([]);
      expect(rows).toHaveLength(2);
    });

    it('matches headers regardless of case and separators', () => {
      const shouty = ['Publication', 'Edition', 'City', 'Effective From', 'Published-Rate', 'PROCUREMENT RATE', 'selling_rate'];
      const { rows, problems } = parseRateWorkbook({
        rates: grid([shouty, rateRow()]),
        rules: null,
      });
      expect(problems).toEqual([]);
      expect(rows).toHaveLength(1);
    });

    it('tolerates extra columns the publisher added for their own notes', () => {
      const { rows, problems } = parseRateWorkbook({
        rates: grid([[...RATES_HEADER, 'notes'], [...rateRow(), 'agreed on call']]),
        rules: null,
      });
      expect(problems).toEqual([]);
      expect(rows).toHaveLength(1);
    });
  });

  describe('money', () => {
    it('reads a number cell and a text cell identically', () => {
      const asNumber = parseRateWorkbook(workbook([rateRow({ selling_rate: 1234.5 })]));
      const asText = parseRateWorkbook(workbook([rateRow({ selling_rate: '1234.50' })]));
      expect(asNumber.rows[0]?.sellingRate).toBe('1234.50');
      expect(asText.rows[0]?.sellingRate).toBe('1234.50');
    });

    it('strips rupee symbols and thousands separators', () => {
      const { rows } = parseRateWorkbook(workbook([rateRow({ selling_rate: '₹1,23,456.78' })]));
      expect(rows[0]?.sellingRate).toBe('123456.78');
    });

    it('normalises to exactly two decimal places', () => {
      const { rows } = parseRateWorkbook(workbook([rateRow({ selling_rate: 500 })]));
      expect(rows[0]?.sellingRate).toBe('500.00');
    });

    it('rejects a rate that is not a number, naming the column', () => {
      const { rows, problems } = parseRateWorkbook(workbook([rateRow({ selling_rate: 'TBC' })]));
      expect(rows).toHaveLength(0);
      expect(problems[0]?.message).toMatch(/selling_rate "TBC" is not a rupee amount/);
      expect(problems[0]?.row).toBe(2);
    });

    it('reports every bad money column on a row at once', () => {
      const { problems } = parseRateWorkbook(
        workbook([rateRow({ published_rate: 'x', selling_rate: 'y' })]),
      );
      expect(problems[0]?.message).toMatch(/published_rate/);
      expect(problems[0]?.message).toMatch(/selling_rate/);
    });
  });

  describe('dates', () => {
    it('accepts an ISO date', () => {
      expect(parseRateWorkbook(workbook([rateRow()])).rows[0]?.effectiveFrom).toBe('2027-01-01');
    });

    it('accepts a Date, which is what exceljs gives for a real date cell', () => {
      const { rows, problems } = parseRateWorkbook(
        workbook([rateRow({ effective_from: new Date('2027-03-15T00:00:00Z') })]),
      );
      expect(problems).toEqual([]);
      expect(rows[0]?.effectiveFrom).toBe('2027-03-15');
    });

    it('refuses an ambiguous date rather than guessing the month', () => {
      // 03/04/2027 is March in one country and April in another, and the
      // difference decides which bookings get the new rate.
      const { rows, problems } = parseRateWorkbook(
        workbook([rateRow({ effective_from: '03/04/2027' })]),
      );
      expect(rows).toHaveLength(0);
      expect(problems[0]?.message).toMatch(/must be a date formatted YYYY-MM-DD/);
    });

    it('refuses a date-shaped string that is not a real date', () => {
      const { problems } = parseRateWorkbook(workbook([rateRow({ effective_from: '2027-13-45' })]));
      expect(problems[0]?.message).toMatch(/must be a date/);
    });
  });

  describe('identifying the edition', () => {
    it('requires publication, edition and city together', () => {
      const { problems } = parseRateWorkbook(workbook([rateRow({ city: '' })]));
      expect(problems[0]?.message).toMatch(/all required to identify the rate card/);
    });

    it('rejects the same edition twice, which would race on the version number', () => {
      const { rows, problems } = parseRateWorkbook(workbook([rateRow(), rateRow()]));
      expect(rows).toHaveLength(1);
      expect(problems[0]?.message).toMatch(/already appears on row 2; one row per edition/);
    });

    it('treats casing and padding as the same edition', () => {
      expect(editionKey(' Times Of India ', 'MUMBAI', 'Mumbai')).toBe(
        editionKey('times of india', 'mumbai', 'mumbai'),
      );
    });
  });

  describe('the Rules sheet', () => {
    const rule = (over: Partial<Record<string, CellValue>> = {}): CellValue[] => [
      over.publication ?? 'Times of India',
      over.edition ?? 'Mumbai',
      over.city ?? 'Mumbai',
      over.code ?? 'position:FRONT_PAGE',
      over.label ?? 'Front Page',
      over.category ?? 'POSITION',
      over.kind ?? 'PERCENT',
      over.value ?? '100',
    ];

    it('attaches rules to the edition they name', () => {
      const { rows } = parseRateWorkbook(workbook([rateRow()], [rule()]));
      expect(rows[0]?.rules).toHaveLength(1);
      expect(rows[0]?.rules?.[0]).toMatchObject({
        code: 'position:FRONT_PAGE',
        category: 'POSITION',
        value: '100.0000',
      });
    });

    it('carries rules forward when the sheet is absent', () => {
      // null means "keep what is there", distinct from an empty list.
      expect(parseRateWorkbook(workbook([rateRow()])).rows[0]?.rules).toBeNull();
    });

    it('gives an empty list when the sheet exists but names no rules for an edition', () => {
      const { rows } = parseRateWorkbook(workbook([rateRow()], []));
      expect(rows[0]?.rules).toEqual([]);
    });

    it('uppercases category and kind so "percent" works', () => {
      const { rows } = parseRateWorkbook(
        workbook([rateRow()], [rule({ category: 'position', kind: 'percent' })]),
      );
      expect(rows[0]?.rules?.[0]).toMatchObject({ category: 'POSITION', kind: 'PERCENT' });
    });

    it('strips a percent sign from the value', () => {
      const { rows } = parseRateWorkbook(workbook([rateRow()], [rule({ value: '25%' })]));
      expect(rows[0]?.rules?.[0]?.value).toBe('25.0000');
    });

    it('rejects a malformed rule code', () => {
      const { problems } = parseRateWorkbook(workbook([rateRow()], [rule({ code: 'FRONT PAGE' })]));
      expect(problems[0]?.sheet).toBe('Rules');
      expect(problems[0]?.message).toMatch(/must look like "position:FRONT_PAGE"/);
    });

    it('rejects a non-numeric rule value', () => {
      const { problems } = parseRateWorkbook(workbook([rateRow()], [rule({ value: 'high' })]));
      expect(problems[0]?.message).toMatch(/value "high" is not a number/);
    });

    it('flags rules aimed at an edition with no rate row, rather than dropping them', () => {
      const { problems } = parseRateWorkbook(
        workbook([rateRow()], [rule({ publication: 'Nonexistent Times' })]),
      );
      expect(problems.some((p) => /has no row in the Rates sheet/.test(p.message))).toBe(true);
    });

    it('defaults a blank label to the code, so the column is optional', () => {
      const { rows } = parseRateWorkbook(workbook([rateRow()], [rule({ label: '' })]));
      expect(rows[0]?.rules?.[0]?.label).toBe('position:FRONT_PAGE');
    });
  });

  describe('sheet-level failures', () => {
    it('reports a missing Rates sheet in terms of what to do', () => {
      const { problems } = parseRateWorkbook({ rates: null, rules: null });
      expect(problems[0]?.message).toMatch(/Download the template/);
    });

    it('names every missing column instead of failing on the first', () => {
      const { problems } = parseRateWorkbook({
        rates: grid([['publication', 'edition']]),
        rules: null,
      });
      expect(problems[0]?.message).toMatch(/city/);
      expect(problems[0]?.message).toMatch(/selling_rate/);
    });

    it('refuses a Rules sheet with the wrong columns without silently importing rates', () => {
      const { rows, problems } = parseRateWorkbook({
        rates: grid([RATES_HEADER, rateRow()]),
        rules: grid([['publication', 'code']]),
      });
      // The rates still parse, but the admin is told the premiums were not read.
      expect(rows).toHaveLength(1);
      expect(problems[0]?.message).toMatch(/No premiums were read/);
    });

    it('refuses a sheet longer than the import limit', () => {
      const many = Array.from({ length: 2001 }, (_, i) =>
        rateRow({ edition: `E${i}`, city: `C${i}` }),
      );
      const { rows, problems } = parseRateWorkbook(workbook(many));
      expect(rows).toHaveLength(0);
      expect(problems[0]?.message).toMatch(/exceeds the 2000 row limit/);
    });
  });
});
