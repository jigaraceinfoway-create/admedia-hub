import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma, RateCardStatus } from '@prisma/client';
import ExcelJS from 'exceljs';
import { PrismaService } from '../../prisma/prisma.service';
import type { Principal } from '../../common/principal';
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from '../../config/upload-limits';
import { FileTooLargeError } from '../storage/storage.service';
import { toRuleRow } from './rate-admin.service';
import { checkRevision, type RevisionRule } from './rate-revision';
import {
  editionKey,
  parseRateWorkbook,
  RATES_HEADERS,
  RULES_HEADERS,
  type CellValue,
  type ParsedRateRow,
  type SheetGrid,
  type WorkbookProblem,
} from './rate-workbook';
import { ImportChangedError, InvalidWorkbookError } from './admin.errors';

/** .xlsx is a ZIP container; anything else is not a workbook whatever it claims. */
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];

export interface ImportRowReport {
  readonly sheetRow: number;
  readonly edition: string;
  readonly editionId: string | null;
  readonly effectiveFrom: string;
  readonly publishedRate: string;
  readonly procurementRate: string;
  readonly sellingRate: string;
  /** Margin per unit the row implies. Admin/Owner only (I-2). */
  readonly marginPerUnit: string;
  readonly currentVersion: number | null;
  readonly newVersion: number | null;
  readonly ruleCount: number;
  readonly rulesCarriedForward: boolean;
  readonly problems: string[];
}

export interface ImportPreview {
  /** Identifies the exact bytes previewed, so commit cannot apply a different file. */
  readonly checksum: string;
  readonly totalRows: number;
  readonly applicable: number;
  readonly rejected: number;
  readonly workbookProblems: WorkbookProblem[];
  readonly rows: ImportRowReport[];
}

/**
 * Excel upload for rate cards (FR-PRC-04).
 *
 * Deliberately two-phase. A bulk rate change is the highest-consequence edit in
 * the system and versions are append-only (I-3), so publishing forty cards and
 * finding row thirty-one wrong cannot be undone — it can only be followed by
 * forty corrections. Preview changes nothing; commit is all-or-nothing.
 *
 * Commit re-reads and re-validates the uploaded bytes rather than trusting a
 * server-side draft. That keeps the endpoint stateless, and the checksum from
 * the preview is what stops a different file being committed against a report
 * the admin read and approved.
 */
@Injectable()
export class RateImportService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Flatten whatever exceljs hands back into a scalar.
   *
   * A cell can be a string, number, Date, rich text, a hyperlink object, an
   * error, or a formula. For a formula we take the cached result — that is the
   * number Excel was displaying, and therefore the number the publisher meant.
   * A formula with no cached result reads as empty and the row is refused,
   * which is right: we have no value and must not invent one.
   */
  private cell(value: ExcelJS.CellValue): CellValue {
    if (value === null || value === undefined) return null;
    if (typeof value === 'string' || typeof value === 'number') return value;
    if (typeof value === 'boolean') return String(value);
    if (value instanceof Date) return value as unknown as CellValue;
    if (typeof value === 'object') {
      if ('richText' in value) return value.richText.map((r) => r.text).join('');
      if ('formula' in value || 'sharedFormula' in value) {
        const result = (value as ExcelJS.CellFormulaValue).result;
        return result === undefined ? null : this.cell(result as ExcelJS.CellValue);
      }
      if ('text' in value) return String(value.text);
      if ('error' in value) return null;
    }
    return null;
  }

  private toGrid(sheet: ExcelJS.Worksheet | undefined): SheetGrid | null {
    if (!sheet) return null;
    const width = Math.max(sheet.columnCount, 1);
    const rows: CellValue[][] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const cells: CellValue[] = [];
      for (let c = 1; c <= width; c += 1) {
        cells.push(this.cell(row.getCell(c).value));
      }
      rows.push(cells);
    });
    return { rows };
  }

  /** Sheet lookup is case-insensitive; publishers rename tabs. */
  private sheet(book: ExcelJS.Workbook, name: string): ExcelJS.Worksheet | undefined {
    return book.worksheets.find((w) => w.name.trim().toLowerCase() === name.toLowerCase());
  }

  private async read(contentBase64: string) {
    const buffer = Buffer.from(contentBase64, 'base64');
    if (buffer.length === 0) throw new InvalidWorkbookError('the uploaded file is empty');
    if (buffer.length > MAX_UPLOAD_BYTES) {
      throw new FileTooLargeError(MAX_UPLOAD_MB);
    }
    // The extension and the declared type are both caller-supplied; the leading
    // bytes are not (AGENTS.md §5.4).
    if (!ZIP_MAGIC.every((byte, i) => buffer[i] === byte)) {
      throw new InvalidWorkbookError(
        'this is not an .xlsx workbook (expected a ZIP container). Export as "Excel Workbook", not CSV or .xls',
      );
    }

    const book = new ExcelJS.Workbook();
    try {
      await book.xlsx.load(buffer);
    } catch (error) {
      throw new InvalidWorkbookError(
        `the workbook could not be read: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }

    const checksum = createHash('sha256').update(buffer).digest('hex').slice(0, 16);
    return {
      checksum,
      parsed: parseRateWorkbook({
        rates: this.toGrid(this.sheet(book, 'Rates')),
        rules: this.toGrid(this.sheet(book, 'Rules')),
      }),
    };
  }

  /**
   * Resolve every row against the catalogue and the current rate cards, and run
   * the same checks the single-edition form runs.
   */
  private async report(rows: ParsedRateRow[]): Promise<ImportRowReport[]> {
    if (rows.length === 0) return [];

    const editions = await this.prisma.publicationEdition.findMany({
      select: {
        id: true,
        editionName: true,
        city: { select: { name: true } },
        publication: { select: { name: true } },
        rateCards: {
          orderBy: { version: 'desc' },
          take: 1,
          select: {
            version: true,
            effectiveFrom: true,
            rateRules: {
              select: { code: true, label: true, category: true, kind: true, value: true },
            },
          },
        },
      },
    });

    const byKey = new Map(
      editions.map((e) => [editionKey(e.publication.name, e.editionName, e.city.name), e]),
    );

    return rows.map((row) => {
      const label = `${row.publication} / ${row.edition} (${row.city})`;
      const edition = byKey.get(editionKey(row.publication, row.edition, row.city));
      const marginPerUnit = (Number(row.sellingRate) - Number(row.procurementRate)).toFixed(2);

      const base = {
        sheetRow: row.sheetRow,
        edition: label,
        effectiveFrom: row.effectiveFrom,
        publishedRate: row.publishedRate,
        procurementRate: row.procurementRate,
        sellingRate: row.sellingRate,
        marginPerUnit,
      };

      if (!edition) {
        return {
          ...base,
          editionId: null,
          currentVersion: null,
          newVersion: null,
          ruleCount: 0,
          rulesCarriedForward: false,
          problems: [
            'no edition matches this publication, edition and city — check the spelling against the template',
          ],
        };
      }

      const current = edition.rateCards[0];
      if (!current) {
        return {
          ...base,
          editionId: edition.id,
          currentVersion: null,
          newVersion: null,
          ruleCount: 0,
          rulesCarriedForward: false,
          problems: ['this edition has no rate card yet; create the first version before importing'],
        };
      }

      const carriedForward = row.rules === null;
      const rules: RevisionRule[] = carriedForward
        ? current.rateRules.map((r) => ({
            code: r.code,
            label: r.label,
            category: r.category,
            kind: r.kind,
            value: r.value.toFixed(4),
          }))
        : row.rules!;

      const problems = checkRevision({
        procurementRate: row.procurementRate,
        sellingRate: row.sellingRate,
        effectiveFrom: row.effectiveFrom,
        currentEffectiveFrom: current.effectiveFrom.toISOString().slice(0, 10),
        rules,
      }).map((p) => p.message);

      return {
        ...base,
        editionId: edition.id,
        currentVersion: current.version,
        newVersion: problems.length === 0 ? current.version + 1 : null,
        ruleCount: rules.length,
        rulesCarriedForward: carriedForward,
        problems,
      };
    });
  }

  /** Parse and validate without writing anything. */
  async preview(contentBase64: string): Promise<ImportPreview> {
    const { checksum, parsed } = await this.read(contentBase64);
    const rows = await this.report(parsed.rows);
    return {
      checksum,
      totalRows: rows.length,
      applicable: rows.filter((r) => r.problems.length === 0).length,
      rejected: rows.filter((r) => r.problems.length > 0).length,
      workbookProblems: parsed.problems,
      rows,
    };
  }

  /**
   * Apply the import.
   *
   * All rows or none. A partial import of a rate sheet leaves the catalogue in
   * a state nobody chose: some editions on the new prices, some on the old,
   * with no record of where the boundary fell.
   */
  async commit(principal: Principal, contentBase64: string, expectedChecksum: string) {
    const { checksum, parsed } = await this.read(contentBase64);
    if (checksum !== expectedChecksum) {
      throw new ImportChangedError();
    }

    const rows = await this.report(parsed.rows);

    const blocking = rows.filter((r) => r.problems.length > 0);
    if (blocking.length > 0 || parsed.problems.length > 0) {
      throw new InvalidWorkbookError(
        `${blocking.length} row(s) and ${parsed.problems.length} sheet-level problem(s) must be fixed before importing; nothing was changed`,
      );
    }
    if (rows.length === 0) {
      throw new InvalidWorkbookError('the workbook contains no rate rows');
    }

    const parsedByRow = new Map(parsed.rows.map((r) => [r.sheetRow, r]));

    return this.prisma.$transaction(async (tx) => {
      const published: { edition: string; version: number }[] = [];

      for (const row of rows) {
        const source = parsedByRow.get(row.sheetRow)!;
        const current = await tx.rateCard.findFirstOrThrow({
          where: { editionId: row.editionId! },
          orderBy: { version: 'desc' },
          select: {
            version: true,
            publishedRate: true,
            procurementRate: true,
            sellingRate: true,
            rateRules: {
              select: { code: true, label: true, category: true, kind: true, value: true },
            },
          },
        });

        const rules: RevisionRule[] =
          source.rules ??
          current.rateRules.map((r) => ({
            code: r.code,
            label: r.label,
            category: r.category,
            kind: r.kind,
            value: r.value.toFixed(4),
          }));

        // Nothing is updated: a new version is inserted and the previous one is
        // left exactly as it was, so bookings priced under it reprice identically
        // forever (I-3, I-4).
        const created = await tx.rateCard.create({
          data: {
            editionId: row.editionId!,
            version: current.version + 1,
            status: RateCardStatus.ACTIVE,
            effectiveFrom: new Date(row.effectiveFrom),
            effectiveTo: null,
            publishedRate: row.publishedRate,
            procurementRate: row.procurementRate,
            sellingRate: row.sellingRate,
          },
          select: { id: true, version: true },
        });

        if (rules.length > 0) {
          await tx.rateRule.createMany({ data: rules.map((r) => toRuleRow(created.id, r)) });
        }

        await tx.auditLog.create({
          data: {
            entityType: 'rate_card',
            entityId: created.id,
            action: 'rate_card_revised',
            oldValue: {
              version: current.version,
              publishedRate: current.publishedRate.toFixed(2),
              procurementRate: current.procurementRate.toFixed(2),
              sellingRate: current.sellingRate.toFixed(2),
            } as Prisma.InputJsonValue,
            newValue: {
              version: created.version,
              publishedRate: row.publishedRate,
              procurementRate: row.procurementRate,
              sellingRate: row.sellingRate,
              effectiveFrom: row.effectiveFrom,
              // Which import produced this, and which line of it.
              source: 'excel_import',
              importChecksum: checksum,
              sheetRow: row.sheetRow,
            } as Prisma.InputJsonValue,
            performedById: principal.userId,
          },
        });

        published.push({ edition: row.edition, version: created.version });
      }

      return { checksum, published: published.length, versions: published };
    });
  }

  /**
   * A workbook pre-filled with every edition and its current rates.
   *
   * Without this the publisher has to guess the column names and spell each
   * edition exactly as the catalogue does, which is the single most common way
   * an import fails.
   */
  async template(): Promise<Buffer> {
    const editions = await this.prisma.publicationEdition.findMany({
      orderBy: [{ publication: { name: 'asc' } }, { editionName: 'asc' }],
      select: {
        editionName: true,
        city: { select: { name: true } },
        publication: { select: { name: true } },
        rateCards: {
          orderBy: { version: 'desc' },
          take: 1,
          select: {
            effectiveFrom: true,
            publishedRate: true,
            procurementRate: true,
            sellingRate: true,
            rateRules: {
              orderBy: [{ category: 'asc' }, { code: 'asc' }],
              select: { code: true, label: true, category: true, kind: true, value: true },
            },
          },
        },
      },
    });

    const book = new ExcelJS.Workbook();
    book.creator = 'AdMedia Hub';

    const rates = book.addWorksheet('Rates');
    rates.addRow([...RATES_HEADERS]);
    const rules = book.addWorksheet('Rules');
    rules.addRow([...RULES_HEADERS]);

    for (const e of editions) {
      const current = e.rateCards[0];
      rates.addRow([
        safe(e.publication.name),
        safe(e.editionName),
        safe(e.city.name),
        current ? current.effectiveFrom.toISOString().slice(0, 10) : '',
        current ? Number(current.publishedRate.toFixed(2)) : '',
        current ? Number(current.procurementRate.toFixed(2)) : '',
        current ? Number(current.sellingRate.toFixed(2)) : '',
      ]);

      for (const rule of current?.rateRules ?? []) {
        rules.addRow([
          safe(e.publication.name),
          safe(e.editionName),
          safe(e.city.name),
          safe(rule.code),
          safe(rule.label),
          rule.category,
          rule.kind,
          Number(rule.value.toFixed(4)),
        ]);
      }
    }

    for (const sheet of [rates, rules]) {
      sheet.getRow(1).font = { bold: true };
      sheet.columns.forEach((column) => {
        column.width = 22;
      });
      sheet.views = [{ state: 'frozen', ySplit: 1 }];
    }

    const notes = book.addWorksheet('Read me');
    [
      ['How to use this workbook'],
      [''],
      ['1. The Rates sheet is pre-filled with every edition and its current rates.'],
      ['2. Change the numbers you want to change. Leave the rest as they are.'],
      ['3. effective_from must be YYYY-MM-DD, and on or after the current version’s date.'],
      ['4. Delete a Rates row to leave that edition alone.'],
      [''],
      ['Premiums'],
      ['Delete the whole Rules sheet to keep the existing premiums unchanged.'],
      ['If the Rules sheet is present, it replaces the premiums for every edition listed in Rates.'],
      ['Every edition needs a rule for each of colour:BW, colour:TWO_COLOUR and colour:FOUR_COLOUR.'],
      [''],
      ['Nothing is changed until you review the preview and confirm.'],
      ['Publishing never edits an existing version, so bookings keep the rate they were made at.'],
      ['Paste values rather than formulas: a formula’s cached result may be stale.'],
    ].forEach((line) => notes.addRow(line));
    notes.getRow(1).font = { bold: true };
    notes.getColumn(1).width = 100;

    return Buffer.from(await book.xlsx.writeBuffer());
  }
}

/**
 * Neutralise spreadsheet formula injection on the way OUT.
 *
 * A publication named "=cmd|..." is unlikely but the cost of prefixing is a
 * leading apostrophe, and the cost of not doing it is a workbook we generated
 * executing something on someone else's machine (AGENTS.md §8).
 */
function safe(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}
