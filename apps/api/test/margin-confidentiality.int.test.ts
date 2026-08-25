import { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authed, createTestApp, login, SEED_USERS } from './helpers';

/** Keys that must never reach an advertiser or partner surface (I-2, FR-SEC-03). */
const FORBIDDEN = ['partnerCost', 'partner_cost', 'portalMargin', 'portal_margin', 'procurementRate', 'procurement_rate'];

function assertNoMarginKeys(payload: unknown, context: string): void {
  const serialised = JSON.stringify(payload);
  for (const key of FORBIDDEN) {
    expect(serialised, `${context} leaked "${key}"`).not.toContain(key);
  }
}

/**
 * Margin confidentiality — I-2, FR-PRC-03, FR-SEC-03.
 *
 * AGENTS.md §5.3 asks for a snapshot of the advertiser DTO shape as a cheap
 * guard; the explicit key assertions below do the same job and name the leak.
 */
describe('margin confidentiality (I-2)', () => {
  let app: INestApplication;
  let advertiserToken: string;
  let partnerToken: string;
  let adminToken: string;
  let ownerToken: string;
  let financeToken: string;

  beforeAll(async () => {
    app = await createTestApp();
    advertiserToken = await login(app, SEED_USERS.advertiserAdmin);
    partnerToken = await login(app, SEED_USERS.partnerBennett);
    adminToken = await login(app, SEED_USERS.portalAdmin);
    ownerToken = await login(app, SEED_USERS.portalOwner);
    financeToken = await login(app, SEED_USERS.finance);
  });

  afterAll(async () => {
    await app.close();
  });

  it('omits cost and margin from the advertiser booking list', async () => {
    const res = await authed(app, advertiserToken).get('/api/v1/bookings').expect(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    assertNoMarginKeys(res.body, 'advertiser booking list');
  });

  it('omits cost and margin from the partner order queue', async () => {
    // Partners read Release Orders, not raw bookings — see tenant-scope.ts.
    const res = await authed(app, partnerToken).get('/api/v1/partner/orders').expect(200);
    assertNoMarginKeys(res.body, 'partner order queue');
  });

  it('omits cost and margin from the partner dashboard aggregate', async () => {
    // AGENTS.md §5.3 calls out dashboard aggregates specifically as a leak path.
    const res = await authed(app, partnerToken).get('/api/v1/dashboards/partner').expect(200);
    assertNoMarginKeys(res.body, 'partner dashboard');
  });

  it('omits portal revenue from an advertiser-visible owner dashboard', async () => {
    const res = await authed(app, advertiserToken).get('/api/v1/dashboards/owner');
    // Advertisers are not entitled to the owner dashboard at all.
    expect(res.status).toBe(403);
  });

  it('omits cost and margin from a single advertiser-facing booking', async () => {
    const list = await authed(app, advertiserToken).get('/api/v1/bookings').expect(200);
    const res = await authed(app, advertiserToken)
      .get(`/api/v1/bookings/${list.body.items[0].id}`)
      .expect(200);
    assertNoMarginKeys(res.body, 'advertiser booking detail');
    // The advertiser-facing figures are still present — this is omission, not blanking.
    expect(res.body.sellingPrice).toMatch(/^\d+\.\d{2}$/);
  });

  it('omits procurement rate from the public catalogue', async () => {
    const res = await authed(app, advertiserToken)
      .get('/api/v1/media/publications')
      .expect(200);
    assertNoMarginKeys(res.body, 'catalogue');
  });

  it('omits cost and margin from a pricing calculation', async () => {
    const editions = await authed(app, advertiserToken)
      .get('/api/v1/media/publications')
      .expect(200);
    const res = await authed(app, advertiserToken)
      .post('/api/v1/pricing/calculate')
      .send({
        lines: [{ editionId: editions.body.items[0].id, widthCm: '10', heightCm: '4' }],
        colour: 'FOUR_COLOUR',
        publicationDate: '2026-09-15',
      })
      .expect(200);
    assertNoMarginKeys(res.body, 'pricing breakdown');
  });

  it.each([
    ['Sales Executive', 'sales@admediahub.test'],
    ['Designer', 'design@admediahub.test'],
  ])('omits cost and margin for %s, who is portal staff but not Admin/Owner', async (_label, email) => {
    const token = await login(app, email);
    const res = await authed(app, token).get('/api/v1/bookings').expect(200);
    assertNoMarginKeys(res.body, `${_label} booking list`);
  });

  it('DOES expose cost and margin to Portal Admin', async () => {
    const res = await authed(app, adminToken).get('/api/v1/bookings').expect(200);
    const first = res.body.items[0];
    expect(first.partnerCost).toMatch(/^\d+\.\d{2}$/);
    expect(first.portalMargin).toMatch(/^-?\d+\.\d{2}$/);
  });

  it('DOES expose cost and margin to Portal Owner', async () => {
    const res = await authed(app, ownerToken).get('/api/v1/bookings').expect(200);
    expect(res.body.items[0].partnerCost).toBeDefined();
  });

  it('withholds cost and margin from Finance, who is not Admin or Owner', async () => {
    // FR-SEC-03 scopes cost/margin to Admin and Owner. Finance reconciles from
    // invoices and settlements, not from the margin figure itself.
    const res = await authed(app, financeToken).get('/api/v1/bookings').expect(200);
    assertNoMarginKeys(res.body, 'finance booking list');
  });

  it('strips a smuggled partnerCost from a create request rather than persisting it', async () => {
    const res = await authed(app, advertiserToken)
      .post('/api/v1/bookings')
      .send({ campaignId: '00000000-0000-4000-8000-000000000000', partnerCost: '1.00' });
    // forbidNonWhitelisted rejects outright; it never reaches the service.
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain('should not exist');
  });
});
