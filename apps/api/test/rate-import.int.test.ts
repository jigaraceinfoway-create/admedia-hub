import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authed, createTestApp, login, SEED_USERS } from './helpers';

/**
 * Excel upload for rate cards (FR-PRC-04).
 *
 * Every test here builds a real .xlsx and pushes it through the real endpoints,
 * because the interesting failures are in the file, not in the JSON.
 */
describe('rate card Excel import', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let admin: string;
  let advertiser: string;

  interface EditionRef {
    publication: string;
    edition: string;
    city: string;
    id: string;
  }
  let first: EditionRef;
  let second: EditionRef;

  const RATES = [
    'publication',
    'edition',
    'city',
    'effective_from',
    'published_rate',
    'procurement_rate',
    'selling_rate',
  ];
  const RULES = ['publication', 'edition', 'city', 'code', 'label', 'category', 'kind', 'value'];

  /** Build a workbook in memory and return it base64, as the endpoint takes it. */
  async function workbook(
    rateRows: unknown[][],
    ruleRows?: unknown[][],
    opts: { ratesSheetName?: string } = {},
  ): Promise<string> {
    const book = new ExcelJS.Workbook();
    const rates = book.addWorksheet(opts.ratesSheetName ?? 'Rates');
    rates.addRow(RATES);
    rateRows.forEach((r) => rates.addRow(r));
    if (ruleRows) {
      const rules = book.addWorksheet('Rules');
      rules.addRow(RULES);
      ruleRows.forEach((r) => rules.addRow(r));
    }
    return Buffer.from(await book.xlsx.writeBuffer()).toString('base64');
  }

  function rateRow(e: EditionRef, over: Partial<Record<string, unknown>> = {}): unknown[] {
    return [
      e.publication,
      e.edition,
      e.city,
      over.effective_from ?? '2028-01-01',
      over.published_rate ?? 600,
      over.procurement_rate ?? 400,
      over.selling_rate ?? 600,
    ];
  }

  function colourRules(e: EditionRef): unknown[][] {
    return [
      [e.publication, e.edition, e.city, 'colour:BW', 'B/W', 'COLOUR', 'MULTIPLIER', 1],
      [e.publication, e.edition, e.city, 'colour:TWO_COLOUR', '2C', 'COLOUR', 'MULTIPLIER', 1.2],
      [e.publication, e.edition, e.city, 'colour:FOUR_COLOUR', '4C', 'COLOUR', 'MULTIPLIER', 1.5],
    ];
  }

  async function preview(content: string) {
    return authed(app, admin).post('/api/v1/admin/rate-cards/import/preview').send({ contentBase64: content });
  }

  async function commit(content: string, checksum: string) {
    return authed(app, admin)
      .post('/api/v1/admin/rate-cards/import/commit')
      .send({ contentBase64: content, checksum });
  }

  beforeAll(async () => {
    app = await createTestApp();
    prisma = new PrismaClient();
    admin = await login(app, SEED_USERS.portalAdmin);
    advertiser = await login(app, SEED_USERS.advertiserAdmin);

    const editions = await prisma.publicationEdition.findMany({
      take: 2,
      orderBy: { editionName: 'asc' },
      select: {
        id: true,
        editionName: true,
        city: { select: { name: true } },
        publication: { select: { name: true } },
      },
    });
    const ref = (e: (typeof editions)[number]): EditionRef => ({
      id: e.id,
      publication: e.publication.name,
      edition: e.editionName,
      city: e.city.name,
    });
    first = ref(editions[0]!);
    second = ref(editions[1]!);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('access (§4.25.2)', () => {
    it('is closed to everyone but Admin and Owner — the sheet carries procurement rates (I-2)', async () => {
      for (const email of [SEED_USERS.advertiserAdmin, SEED_USERS.finance, SEED_USERS.partnerBennett]) {
        const token = await login(app, email);
        const res = await authed(app, token).get('/api/v1/admin/rate-cards/import/template');
        expect(res.status, `${email} downloaded the rate template`).toBe(403);
      }
    });
  });

  describe('the template', () => {
    it('is a real workbook, pre-filled with every edition and its current rates', async () => {
      const res = await authed(app, admin)
        .get('/api/v1/admin/rate-cards/import/template')
        .buffer(true)
        .parse((response, callback) => {
          const chunks: Buffer[] = [];
          response.on('data', (c: Buffer) => chunks.push(c));
          response.on('end', () => callback(null, Buffer.concat(chunks)));
        })
        .expect(200);

      expect(res.headers['content-type']).toMatch(/spreadsheetml\.sheet/);
      expect(res.headers['content-disposition']).toMatch(/attachment; filename=/);

      const book = new ExcelJS.Workbook();
      await book.xlsx.load(res.body);
      const rates = book.getWorksheet('Rates')!;
      expect(rates.getRow(1).values).toContain('selling_rate');

      const editionCount = await prisma.publicationEdition.count();
      expect(rates.rowCount).toBe(editionCount + 1);
      expect(book.getWorksheet('Rules')).toBeDefined();
      expect(book.getWorksheet('Read me')).toBeDefined();
    });

    it('round-trips: downloading and re-uploading it changes nothing that was not edited', async () => {
      const res = await authed(app, admin)
        .get('/api/v1/admin/rate-cards/import/template')
        .buffer(true)
        .parse((response, callback) => {
          const chunks: Buffer[] = [];
          response.on('data', (c: Buffer) => chunks.push(c));
          response.on('end', () => callback(null, Buffer.concat(chunks)));
        })
        .expect(200);

      const back = await preview((res.body as Buffer).toString('base64'));
      expect(back.status).toBe(201);
      // Same dates as the current versions, so nothing is back-dated and every
      // row is applicable. This is the check that the template is actually usable.
      expect(back.body.rejected).toBe(0);
      expect(back.body.applicable).toBe(back.body.totalRows);
    });
  });

  describe('preview changes nothing', () => {
    it('reports what would happen without writing a version', async () => {
      const before = await prisma.rateCard.count();
      const res = await preview(await workbook([rateRow(first)], colourRules(first)));
      expect(res.status).toBe(201);
      expect(res.body.applicable).toBe(1);
      expect(res.body.rows[0]).toMatchObject({
        sheetRow: 2,
        sellingRate: '600.00',
        procurementRate: '400.00',
        marginPerUnit: '200.00',
        rulesCarriedForward: false,
      });
      expect(res.body.rows[0].newVersion).toBe(res.body.rows[0].currentVersion + 1);
      expect(await prisma.rateCard.count()).toBe(before);
    });

    it('reads a number cell and a text cell as the same rupee amount', async () => {
      const res = await preview(
        await workbook([rateRow(first, { selling_rate: '600.00', published_rate: 600 })], colourRules(first)),
      );
      expect(res.body.rows[0].sellingRate).toBe('600.00');
      expect(res.body.rows[0].publishedRate).toBe('600.00');
    });

    it('names a row whose edition does not exist rather than skipping it', async () => {
      const res = await preview(
        await workbook([['Nonexistent Times', 'Nowhere', 'Nowhere', '2028-01-01', 1, 1, 1]]),
      );
      expect(res.body.rejected).toBe(1);
      expect(res.body.rows[0].problems[0]).toMatch(/no edition matches/);
      expect(res.body.rows[0].editionId).toBeNull();
    });

    it('applies the same checks as the single-edition form', async () => {
      const res = await preview(
        await workbook(
          [
            rateRow(first, { selling_rate: 100, procurement_rate: 400 }),
            rateRow(second, { effective_from: '2000-01-01' }),
          ],
          [...colourRules(first), ...colourRules(second)],
        ),
      );
      expect(res.body.rejected).toBe(2);
      expect(JSON.stringify(res.body.rows[0].problems)).toMatch(/below the procurement rate/);
      expect(JSON.stringify(res.body.rows[1].problems)).toMatch(/on or after/);
    });

    it('rejects a sheet whose rules cannot price every colour', async () => {
      const res = await preview(
        await workbook(
          [rateRow(first)],
          [[first.publication, first.edition, first.city, 'colour:BW', 'B/W', 'COLOUR', 'MULTIPLIER', 1]],
        ),
      );
      expect(res.body.rejected).toBe(1);
      expect(JSON.stringify(res.body.rows[0].problems)).toMatch(/every colour must have a rule/);
    });

    it('carries premiums forward when the workbook has no Rules sheet', async () => {
      const res = await preview(await workbook([rateRow(first)]));
      expect(res.body.rows[0].rulesCarriedForward).toBe(true);
      expect(res.body.rows[0].ruleCount).toBeGreaterThan(0);
      expect(res.body.rows[0].problems).toEqual([]);
    });
  });

  describe('rejecting files that are not workbooks', () => {
    it('refuses a CSV renamed .xlsx, by its leading bytes', async () => {
      const csv = Buffer.from('publication,edition\nTimes,Mumbai\n').toString('base64');
      const res = await preview(csv);
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/not an \.xlsx workbook/);
    });

    it('refuses an empty upload', async () => {
      const res = await preview('');
      // Empty fails DTO validation before it reaches the parser.
      expect([400, 422]).toContain(res.status);
    });

    it('refuses a ZIP that is not a workbook', async () => {
      // Correct magic bytes, unreadable contents — the check has to go deeper
      // than the first four bytes.
      const notAWorkbook = Buffer.concat([
        Buffer.from([0x50, 0x4b, 0x03, 0x04]),
        Buffer.from('definitely not a spreadsheet'),
      ]);
      const res = await preview(notAWorkbook.toString('base64'));
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/could not be read/);
    });

    it('tells the admin what to do when the Rates sheet is missing', async () => {
      const res = await preview(await workbook([rateRow(first)], undefined, { ratesSheetName: 'Sheet1' }));
      expect(res.body.workbookProblems[0].message).toMatch(/Download the template/);
      expect(res.body.totalRows).toBe(0);
    });
  });

  describe('commit is all or nothing', () => {
    it('refuses to apply a workbook with any rejected row', async () => {
      const content = await workbook(
        [rateRow(first), rateRow(second, { selling_rate: 1, procurement_rate: 999 })],
        [...colourRules(first), ...colourRules(second)],
      );
      const preflight = await preview(content);
      expect(preflight.body.rejected).toBe(1);

      const before = await prisma.rateCard.count();
      const res = await commit(content, preflight.body.checksum);
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/nothing was changed/);
      // The good row must not have been published either.
      expect(await prisma.rateCard.count()).toBe(before);
    });

    it('publishes every row as a new version, leaving the previous ones intact (I-3)', async () => {
      const content = await workbook(
        [
          rateRow(first, { effective_from: '2028-02-01', selling_rate: 700, procurement_rate: 450 }),
          rateRow(second, { effective_from: '2028-02-01', selling_rate: 800, procurement_rate: 500 }),
        ],
        [...colourRules(first), ...colourRules(second)],
      );
      const preflight = await preview(content);
      expect(preflight.body.applicable).toBe(2);

      const before = await prisma.rateCard.findMany({
        where: { editionId: { in: [first.id, second.id] } },
      });

      const res = await commit(content, preflight.body.checksum);
      expect(res.status).toBe(201);
      expect(res.body.published).toBe(2);

      // Every version that existed before is byte-identical afterwards.
      for (const card of before) {
        const after = await prisma.rateCard.findUniqueOrThrow({ where: { id: card.id } });
        expect(after).toEqual(card);
      }

      const newest = await prisma.rateCard.findFirstOrThrow({
        where: { editionId: first.id },
        orderBy: { version: 'desc' },
      });
      expect(newest.sellingRate.toFixed(2)).toBe('700.00');
    });

    it('prices a new quote at the imported rate', async () => {
      const res = await authed(app, advertiser)
        .post('/api/v1/pricing/calculate')
        .send({
          lines: [{ editionId: first.id, widthCm: '10', heightCm: '4' }],
          colour: 'BW',
          publicationDate: '2028-06-15',
        })
        .expect(200);
      // 40 sq.cm at the imported 700.00.
      expect(res.body.baseAmount).toBe('28000.00');
    });

    it('audits every published row, naming the import it came from (I-6)', async () => {
      const audits = await prisma.auditLog.findMany({
        where: { entityType: 'rate_card', action: 'rate_card_revised' },
        orderBy: { performedAt: 'desc' },
        take: 2,
      });
      expect(audits).toHaveLength(2);
      for (const audit of audits) {
        const after = JSON.stringify(audit.newValue);
        expect(after).toContain('excel_import');
        expect(after).toContain('importChecksum');
        expect(JSON.stringify(audit.oldValue)).toContain('sellingRate');
      }
    });

    it('refuses a commit whose file is not the file that was previewed', async () => {
      const previewed = await workbook([rateRow(first, { effective_from: '2028-03-01' })], colourRules(first));
      const preflight = await preview(previewed);

      // Same shape, different numbers — the admin approved a report for the
      // first file, and this is not that file.
      const swapped = await workbook(
        [rateRow(first, { effective_from: '2028-03-01', selling_rate: 9999 })],
        colourRules(first),
      );

      const before = await prisma.rateCard.count();
      const res = await commit(swapped, preflight.body.checksum);
      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/changed since it was previewed/);
      expect(await prisma.rateCard.count()).toBe(before);
    });

    it('refuses an empty workbook rather than reporting a successful no-op', async () => {
      const content = await workbook([]);
      const preflight = await preview(content);
      const res = await commit(content, preflight.body.checksum);
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/no rate rows/);
    });
  });

  describe('the same edition twice', () => {
    it('is refused, rather than one revision silently losing to the other', async () => {
      const res = await preview(
        await workbook([rateRow(first), rateRow(first, { selling_rate: 999 })], colourRules(first)),
      );
      expect(res.body.workbookProblems.some((p: { message: string }) =>
        /one row per edition/.test(p.message),
      )).toBe(true);
    });
  });
});
