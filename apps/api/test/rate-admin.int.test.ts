import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authed, createTestApp, login, SEED_USERS } from './helpers';

/**
 * Rate and tax administration (FR-PRC-04, FR-MST-01, US-ADM-02).
 *
 * The load-bearing case: revising a rate must change future pricing and leave
 * historical bookings untouched (I-3, I-4).
 */
describe('rate and tax administration', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let admin: string;
  let owner: string;
  let advertiser: string;
  let editionId: string;
  let campaignId: string;

  async function priceOnce(width: string, height: string, date: string) {
    const res = await authed(app, advertiser)
      .post('/api/v1/pricing/calculate')
      .send({
        lines: [{ editionId, widthCm: width, heightCm: height }],
        colour: 'BW',
        publicationDate: date,
      })
      .expect(200);
    return res.body;
  }

  beforeAll(async () => {
    app = await createTestApp();
    prisma = new PrismaClient();
    admin = await login(app, SEED_USERS.portalAdmin);
    owner = await login(app, SEED_USERS.portalOwner);
    advertiser = await login(app, SEED_USERS.advertiserAdmin);

    const edition = await prisma.publicationEdition.findFirstOrThrow({ select: { id: true } });
    editionId = edition.id;
    const campaign = await prisma.campaign.findFirstOrThrow({
      where: { advertiser: { companyName: 'Sunrise Retail Pvt Ltd' } },
      select: { id: true },
    });
    campaignId = campaign.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('access', () => {
    it('is closed to everyone but Admin and Owner (§4.25.2)', async () => {
      for (const email of [
        SEED_USERS.advertiserAdmin,
        SEED_USERS.finance,
        SEED_USERS.partnerBennett,
        'sales@admediahub.test',
      ]) {
        const token = await login(app, email);
        const res = await authed(app, token).get('/api/v1/admin/rate-cards');
        expect(res.status, `${email} reached the rate admin`).toBe(403);
      }
    });

    it('is open to Admin and Owner', async () => {
      await authed(app, admin).get('/api/v1/admin/rate-cards').expect(200);
      await authed(app, owner).get('/api/v1/admin/rate-cards').expect(200);
    });
  });

  describe('listing', () => {
    it('shows the current version with the margin per unit', async () => {
      const res = await authed(app, admin).get('/api/v1/admin/rate-cards').expect(200);
      const row = res.body.find((r: { editionId: string }) => r.editionId === editionId);
      expect(row.current.version).toBeGreaterThan(0);
      expect(Number(row.current.marginPerUnit)).toBeCloseTo(
        Number(row.current.sellingRate) - Number(row.current.procurementRate),
        2,
      );
    });

    it('shows every historical version and how many bookings depend on it', async () => {
      const res = await authed(app, admin)
        .get(`/api/v1/admin/rate-cards/${editionId}/versions`)
        .expect(200);
      expect(res.body.length).toBeGreaterThanOrEqual(2); // seed creates v1 and v2
      expect(res.body[0].version).toBeGreaterThan(res.body[1].version);
      expect(res.body[0]).toHaveProperty('bookingsUsingThisVersion');
    });
  });

  describe('revising a rate (US-ADM-02)', () => {
    it('creates a new version and leaves the previous one byte-identical (I-3)', async () => {
      const before = await prisma.rateCard.findFirstOrThrow({
        where: { editionId },
        orderBy: { version: 'desc' },
      });

      await authed(app, admin)
        .post('/api/v1/admin/rate-cards')
        .send({
          editionId,
          effectiveFrom: '2027-01-01',
          publishedRate: '500.00',
          procurementRate: '350.00',
          sellingRate: '500.00',
          remarks: 'Annual revision',
        })
        .expect(201);

      const after = await prisma.rateCard.findUniqueOrThrow({ where: { id: before.id } });
      // Not merely "still present" — completely unchanged, including status and
      // effectiveTo. Publishing a revision writes to no prior row at all.
      expect(after).toEqual(before);
    });

    it('carries premium rules forward so a rate change does not drop them', async () => {
      const versions = await authed(app, admin)
        .get(`/api/v1/admin/rate-cards/${editionId}/versions`)
        .expect(200);
      const [newest, previous] = versions.body;
      expect(newest.rules.length).toBe(previous.rules.length);
      expect(newest.rules.map((r: { code: string }) => r.code).sort()).toEqual(
        previous.rules.map((r: { code: string }) => r.code).sort(),
      );
    });

    it('prices future bookings at the new rate and history at the old one (I-4)', async () => {
      // The seeded v2 takes effect 2026-01-01; the revision above from 2027-01-01.
      const under2026 = await priceOnce('10', '4', '2026-06-15');
      const under2027 = await priceOnce('10', '4', '2027-06-15');

      // 40 sq.cm at the revised 500.00 = 20,000.
      expect(under2027.baseAmount).toBe('20000.00');
      // The 2026 date still resolves to the version in force then.
      expect(under2026.baseAmount).not.toBe(under2027.baseAmount);
      expect(under2026.lineItems[0].rateCardId).not.toBe(under2027.lineItems[0].rateCardId);
    });

    it('does not reprice a booking that already exists', async () => {
      const booking = await authed(app, advertiser)
        .post('/api/v1/bookings')
        .send({
          campaignId,
          adType: 'DISPLAY',
          colour: 'BW',
          publicationDate: '2027-06-20',
          lines: [{ editionId, widthCm: '10', heightCm: '4', position: 'ANY_PAGE' }],
        })
        .expect(201);
      const originalPrice = booking.body.sellingPrice;
      const item = await prisma.bookingItem.findFirstOrThrow({
        where: { bookingId: booking.body.id },
      });

      // Revise again, sharply.
      await authed(app, admin)
        .post('/api/v1/admin/rate-cards')
        .send({
          editionId,
          effectiveFrom: '2027-01-02',
          publishedRate: '9000.00',
          procurementRate: '5000.00',
          sellingRate: '9000.00',
        })
        .expect(201);

      const reread = await authed(app, advertiser)
        .get(`/api/v1/bookings/${booking.body.id}`)
        .expect(200);
      expect(reread.body.sellingPrice).toBe(originalPrice);

      // And the line item still points at the version it was booked under.
      const itemAfter = await prisma.bookingItem.findUniqueOrThrow({ where: { id: item.id } });
      expect(itemAfter.rateCardId).toBe(item.rateCardId);
    });

    it('rejects a selling rate below the procurement rate', async () => {
      const res = await authed(app, admin).post('/api/v1/admin/rate-cards').send({
        editionId,
        effectiveFrom: '2027-02-01',
        publishedRate: '100.00',
        procurementRate: '200.00',
        sellingRate: '100.00',
      });
      // Every booking under this rate would lose money — a typo, not a strategy.
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/below the procurement rate/);
    });

    it('rejects a revision back-dated before the version it supersedes', async () => {
      const res = await authed(app, admin).post('/api/v1/admin/rate-cards').send({
        editionId,
        effectiveFrom: '2020-01-01',
        publishedRate: '100.00',
        procurementRate: '50.00',
        sellingRate: '100.00',
      });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/on or after/);
    });

    it('rejects duplicate rule codes with a readable message', async () => {
      const res = await authed(app, admin).post('/api/v1/admin/rate-cards').send({
        editionId,
        effectiveFrom: '2027-03-01',
        publishedRate: '100.00',
        procurementRate: '50.00',
        sellingRate: '100.00',
        rules: [
          { code: 'position:PAGE_3', label: 'A', category: 'POSITION', kind: 'PERCENT', value: '10' },
          { code: 'position:PAGE_3', label: 'B', category: 'POSITION', kind: 'PERCENT', value: '20' },
        ],
      });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/appears more than once/);
    });

    it('rejects a rule set that cannot price every colour (FR-PRT-04)', async () => {
      // Dropping a colour does not make the card cheaper, it makes that colour
      // unsellable. Refuse at the point of publication rather than at the point
      // an advertiser tries to book.
      const res = await authed(app, admin)
        .post('/api/v1/admin/rate-cards')
        .send({
          editionId,
          effectiveFrom: '2027-04-01',
          publishedRate: '100.00',
          procurementRate: '50.00',
          sellingRate: '100.00',
          rules: [
            { code: 'colour:BW', label: 'B/W', category: 'COLOUR', kind: 'MULTIPLIER', value: '1' },
          ],
        });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/every colour must have a rule/);
      expect(res.body.message).toMatch(/colour:TWO_COLOUR/);
      expect(res.body.message).toMatch(/colour:FOUR_COLOUR/);
    });

    it('still refuses to price an unconfigured colour if one reaches the database', async () => {
      // Defence in depth. The check above closes the API path, but a card
      // written before that check existed — or by a seed or migration that
      // bypasses the service — must not silently price a 4-colour ad at the
      // mono rate. Written straight through Prisma to simulate exactly that.
      const latest = await prisma.rateCard.findFirstOrThrow({
        where: { editionId },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      await prisma.rateCard.create({
        data: {
          editionId,
          version: latest.version + 1,
          status: 'ACTIVE',
          effectiveFrom: new Date('2027-04-01'),
          publishedRate: '100.00',
          procurementRate: '50.00',
          sellingRate: '100.00',
          rateRules: {
            create: [
              {
                code: 'colour:BW',
                label: 'B/W',
                category: 'COLOUR',
                kind: 'MULTIPLIER',
                value: '1',
              },
            ],
          },
        },
      });

      const res = await authed(app, advertiser)
        .post('/api/v1/pricing/calculate')
        .send({
          lines: [{ editionId, widthCm: '10', heightCm: '4' }],
          colour: 'FOUR_COLOUR',
          publicationDate: '2027-05-01',
        });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/colour "FOUR_COLOUR" is not configured/);
    });

    it('writes an audit row with before and after (I-6)', async () => {
      const audit = await prisma.auditLog.findFirst({
        where: { entityType: 'rate_card', action: 'rate_card_revised' },
        orderBy: { performedAt: 'desc' },
      });
      expect(audit?.oldValue).toBeTruthy();
      expect(audit?.newValue).toBeTruthy();
      expect(JSON.stringify(audit?.newValue)).toContain('sellingRate');
    });
  });

  describe('tax administration', () => {
    it('lists the seeded GST rules, still flagged unconfirmed', async () => {
      const res = await authed(app, admin).get('/api/v1/admin/tax-rules').expect(200);
      const cgst = res.body.find((r: { code: string }) => r.code === 'tax:CGST');
      expect(cgst.value).toBe('9.0000');
      expect(cgst.label).toMatch(/DEFAULT|UNCONFIRMED/);
    });

    it('changes a rate and applies it to new pricing', async () => {
      await authed(app, admin)
        .post('/api/v1/admin/tax-rules')
        .send({
          code: 'tax:CGST',
          label: 'CGST @ 6% [ratified]',
          kind: 'PERCENT',
          value: '6',
          effectiveFrom: '2026-01-01',
          remarks: 'Finance sign-off',
        })
        .expect(201);

      const priced = await priceOnce('10', '4', '2027-06-15');
      const cgst = priced.taxRules.find((t: { code: string }) => t.code === 'tax:CGST');
      // 6% of the taxable amount, not the previous 9%.
      expect(Number(cgst.amount)).toBeCloseTo(Number(priced.taxableAmount) * 0.06, 2);
    });

    it('rejects an implausible percentage rather than trusting a typo', async () => {
      const res = await authed(app, admin).post('/api/v1/admin/tax-rules').send({
        code: 'tax:CGST',
        label: 'oops',
        kind: 'PERCENT',
        value: '900',
        effectiveFrom: '2026-01-01',
      });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/above 100%/);
    });

    it('audits the change with the previous value (I-6)', async () => {
      const audit = await prisma.auditLog.findFirst({
        where: { entityType: 'tax_rule' },
        orderBy: { performedAt: 'desc' },
      });
      expect(audit?.action).toMatch(/tax_rule_/);
      expect(JSON.stringify(audit?.oldValue)).toContain('9.0000');
    });
  });

  describe('change log', () => {
    it('shows who changed what', async () => {
      const res = await authed(app, admin).get('/api/v1/admin/changes').expect(200);
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body[0].performedBy.fullName).toBeTruthy();
      expect(['rate_card', 'tax_rule']).toContain(res.body[0].entityType);
    });
  });
});
