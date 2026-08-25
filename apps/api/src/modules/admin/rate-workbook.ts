import { Decimal } from 'decimal.js';

Decimal.set({ precision: 34, rounding: Decimal.ROUND_HALF_UP });

/**
 * The rate-card spreadsheet grammar (FR-PRC-04).
 *
 * Pure: it takes a grid of already-read cells and produces rows plus problems.
 * exceljs does the file reading; nothing here touches a file, a clock or the
 * database, so every shape a publisher's sheet can take is cheap to test.
 *
 * Two sheets, because rules are one-to-many with editions and cramming both
 * into one sheet means either a wide sheet of sparse rule columns or a long
 * sheet that repeats every rate on every line:
 *
 *   Rates   publication | edition | city | effective_from | published | procurement | selling
 *   Rules   publication | edition | city | code | label | category | kind | value
 *
 * A missing Rules sheet is not an error: it means "change the rates, keep the
 * premiums", which is the same carry-forward the single-edition form does.
 */

/** A real date cell arrives as a Date; everything else flattens to text or a number. */
export type CellValue = string | number | Date | null;

export interface SheetGrid {
  /** Row 1 is the header. Every row is the same length as the header. */
  readonly rows: readonly (readonly CellValue[])[];
}

export interface WorkbookInput {
  readonly rates: SheetGrid | null;
  readonly rules: SheetGrid | null;
}

export interface ParsedRule {
  readonly code: string;
  readonly label: string;
  readonly category: string;
  readonly kind: string;
  readonly value: string;
}

export interface ParsedRateRow {
  /** 1-based row number in the Rates sheet, so a problem points at a cell. */
  readonly sheetRow: number;
  readonly publication: string;
  readonly edition: string;
  readonly city: string;
  readonly effectiveFrom: string;
  readonly publishedRate: string;
  readonly procurementRate: string;
  readonly sellingRate: string;
  /** Null when the Rules sheet is absent — carry the current rules forward. */
  readonly rules: ParsedRule[] | null;
}

export interface WorkbookProblem {
  readonly sheet: 'Rates' | 'Rules' | 'Workbook';
  /** 1-based; 0 when the problem is about the sheet as a whole. */
  readonly row: number;
  readonly message: string;
}

export interface ParsedWorkbook {
  readonly rows: ParsedRateRow[];
  readonly problems: WorkbookProblem[];
}

export const RATES_HEADERS = [
  'publication',
  'edition',
  'city',
  'effective_from',
  'published_rate',
  'procurement_rate',
  'selling_rate',
] as const;

export const RULES_HEADERS = [
  'publication',
  'edition',
  'city',
  'code',
  'label',
  'category',
  'kind',
  'value',
] as const;

/** Rows above this are refused outright rather than parsed into memory. */
export const MAX_IMPORT_ROWS = 2000;

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;
const RULE_VALUE = /^-?\d{1,10}(\.\d{1,4})?$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function text(cell: CellValue): string {
  if (cell === null || cell === undefined) return '';
  // A Date stringifies to a locale-dependent form, which must never be parsed
  // back as a number or a code; ISO keeps it unambiguous.
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  return String(cell).trim();
}

/**
 * Money read from a spreadsheet arrives as a number as often as a string, and
 * a JS number has already lost the exact decimal by the time we see it. Going
 * through Decimal and fixing to two places is the only way the sheet's 1234.5
 * and "1234.50" mean the same thing (I-7).
 */
function money(cell: CellValue): string | null {
  const raw = text(cell).replace(/[,\s₹]/g, '');
  if (raw === '') return null;
  if (!/^-?\d*\.?\d+$/.test(raw)) return null;
  const value = new Decimal(raw);
  if (!value.isFinite()) return null;
  return value.toFixed(2);
}

function ruleValue(cell: CellValue): string | null {
  const raw = text(cell).replace(/[,\s%]/g, '');
  if (raw === '') return null;
  if (!/^-?\d*\.?\d+$/.test(raw)) return null;
  return new Decimal(raw).toFixed(4);
}

/**
 * Dates arrive as an ISO string, a localised string, or a JS Date that exceljs
 * already converted from Excel's serial number. Anything ambiguous is refused
 * rather than guessed: reading 03/04/2027 as March or April changes which
 * bookings get the new rate.
 */
function isoDate(cell: CellValue): string | null {
  if (cell === null) return null;
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  const raw = text(cell);
  if (raw === '') return null;
  if (ISO_DATE.test(raw)) {
    const parsed = new Date(`${raw}T00:00:00Z`);
    return Number.isNaN(parsed.getTime()) ? null : raw;
  }
  return null;
}

/** Case- and separator-insensitive, so "Published Rate" matches published_rate. */
function normaliseHeader(cell: CellValue): string {
  return text(cell).toLowerCase().replace(/[\s-]+/g, '_');
}

function headerIndex(grid: SheetGrid, expected: readonly string[]): Map<string, number> | null {
  const header = grid.rows[0];
  if (!header) return null;
  const found = new Map<string, number>();
  header.forEach((cell, i) => {
    const name = normaliseHeader(cell);
    if (expected.includes(name) && !found.has(name)) found.set(name, i);
  });
  return expected.every((h) => found.has(h)) ? found : null;
}

function missingHeaders(grid: SheetGrid, expected: readonly string[]): string[] {
  const header = grid.rows[0] ?? [];
  const present = new Set(header.map(normaliseHeader));
  return expected.filter((h) => !present.has(h));
}

/** Identifies which edition a row is about. Case-insensitive, trimmed. */
export function editionKey(publication: string, edition: string, city: string): string {
  return [publication, edition, city].map((p) => p.trim().toLowerCase()).join('||');
}

function isBlankRow(row: readonly CellValue[]): boolean {
  return row.every((cell) => text(cell) === '');
}

export function parseRateWorkbook(input: WorkbookInput): ParsedWorkbook {
  const problems: WorkbookProblem[] = [];

  if (!input.rates) {
    return {
      rows: [],
      problems: [
        {
          sheet: 'Workbook',
          row: 0,
          message: 'No "Rates" sheet found. Download the template and fill that in.',
        },
      ],
    };
  }

  const rateHeaders = headerIndex(input.rates, RATES_HEADERS);
  if (!rateHeaders) {
    return {
      rows: [],
      problems: [
        {
          sheet: 'Rates',
          row: 1,
          message: `Missing column(s): ${missingHeaders(input.rates, RATES_HEADERS).join(', ')}`,
        },
      ],
    };
  }

  const dataRows = input.rates.rows.slice(1);
  if (dataRows.length > MAX_IMPORT_ROWS) {
    return {
      rows: [],
      problems: [
        {
          sheet: 'Rates',
          row: 0,
          message: `${dataRows.length} rows exceeds the ${MAX_IMPORT_ROWS} row limit for one import.`,
        },
      ],
    };
  }

  // ─── Rules sheet, grouped by edition ──────────────────────────────────────
  const rulesByEdition = new Map<string, ParsedRule[]>();
  if (input.rules) {
    const ruleHeaders = headerIndex(input.rules, RULES_HEADERS);
    if (!ruleHeaders) {
      problems.push({
        sheet: 'Rules',
        row: 1,
        message: `Missing column(s): ${missingHeaders(input.rules, RULES_HEADERS).join(', ')}. No premiums were read; existing ones would carry forward.`,
      });
    } else {
      input.rules.rows.slice(1).forEach((row, i) => {
        const sheetRow = i + 2;
        if (isBlankRow(row)) return;

        const at = (name: string): CellValue => row[ruleHeaders.get(name)!] ?? null;
        const key = editionKey(text(at('publication')), text(at('edition')), text(at('city')));
        const code = text(at('code'));
        const value = ruleValue(at('value'));

        if (code === '') {
          problems.push({ sheet: 'Rules', row: sheetRow, message: 'code is required' });
          return;
        }
        if (!/^[a-z]+:[A-Z0-9_]+$/.test(code)) {
          problems.push({
            sheet: 'Rules',
            row: sheetRow,
            message: `code "${code}" must look like "position:FRONT_PAGE"`,
          });
          return;
        }
        if (value === null || !RULE_VALUE.test(value)) {
          problems.push({
            sheet: 'Rules',
            row: sheetRow,
            message: `value "${text(at('value'))}" is not a number`,
          });
          return;
        }

        const list = rulesByEdition.get(key) ?? [];
        list.push({
          code,
          label: text(at('label')) || code,
          category: text(at('category')).toUpperCase(),
          kind: text(at('kind')).toUpperCase(),
          value,
        });
        rulesByEdition.set(key, list);
      });
    }
  }

  // ─── Rates sheet ──────────────────────────────────────────────────────────
  const rows: ParsedRateRow[] = [];
  const seen = new Map<string, number>();

  dataRows.forEach((row, i) => {
    const sheetRow = i + 2;
    if (isBlankRow(row)) return;

    const at = (name: string): CellValue => row[rateHeaders.get(name)!] ?? null;
    const publication = text(at('publication'));
    const edition = text(at('edition'));
    const city = text(at('city'));

    if (publication === '' || edition === '' || city === '') {
      problems.push({
        sheet: 'Rates',
        row: sheetRow,
        message: 'publication, edition and city are all required to identify the rate card',
      });
      return;
    }

    const key = editionKey(publication, edition, city);
    const previous = seen.get(key);
    if (previous !== undefined) {
      // Two revisions of one edition in a single import would race on the
      // version number and leave whichever lost silently discarded.
      problems.push({
        sheet: 'Rates',
        row: sheetRow,
        message: `${publication} / ${edition} already appears on row ${previous}; one row per edition`,
      });
      return;
    }
    seen.set(key, sheetRow);

    const effectiveFrom = isoDate(at('effective_from'));
    if (effectiveFrom === null) {
      problems.push({
        sheet: 'Rates',
        row: sheetRow,
        message: `effective_from "${text(at('effective_from'))}" must be a date formatted YYYY-MM-DD`,
      });
      return;
    }

    const published = money(at('published_rate'));
    const procurement = money(at('procurement_rate'));
    const selling = money(at('selling_rate'));
    const bad = (
      [
        ['published_rate', published, at('published_rate')],
        ['procurement_rate', procurement, at('procurement_rate')],
        ['selling_rate', selling, at('selling_rate')],
      ] as const
    ).filter(([, parsed]) => parsed === null || !MONEY.test(parsed));

    if (bad.length > 0) {
      problems.push({
        sheet: 'Rates',
        row: sheetRow,
        message: bad
          .map(([name, , raw]) => `${name} "${text(raw)}" is not a rupee amount`)
          .join('; '),
      });
      return;
    }

    rows.push({
      sheetRow,
      publication,
      edition,
      city,
      effectiveFrom,
      publishedRate: published!,
      procurementRate: procurement!,
      sellingRate: selling!,
      rules: input.rules ? (rulesByEdition.get(key) ?? []) : null,
    });
  });

  // A Rules sheet naming an edition the Rates sheet does not is a typo worth
  // reporting: the premiums would be silently dropped otherwise.
  for (const key of rulesByEdition.keys()) {
    if (!seen.has(key)) {
      problems.push({
        sheet: 'Rules',
        row: 0,
        message: `rules given for "${key.split('||').join(' / ')}" but that edition has no row in the Rates sheet`,
      });
    }
  }

  return { rows, problems };
}
