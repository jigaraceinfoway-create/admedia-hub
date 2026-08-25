import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authed, createTestApp, login, SEED_PASSWORD, SEED_USERS } from './helpers';

/**
 * Tenancy isolation — I-1, FR-AUTH-03, NFR-SEC-02, US-MPT-03.
 *
 * AGENTS.md §5.3: "This suite grows with every new partner-facing endpoint; it
 * is the one suite that must never be skipped for time."
 *
 * The seed gives both partners an Ahmedabad edition specifically so this has
 * real overlapping data to isolate.
 */
describe('tenancy isolation (I-1)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let bennettToken: string;
  let lokToken: string;
  let adminToken: string;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = new PrismaClient();
    bennettToken = await login(app, SEED_USERS.partnerBennett);
    lokToken = await login(app, SEED_USERS.partnerLok);
    adminToken = await login(app, SEED_USERS.portalAdmin);

    // This suite creates its own Release Orders rather than relying on another
    // suite having left some behind — a suite that depends on execution order
    // fails for reasons that have nothing to do with what it tests (§5.2).
    await seedReleaseOrdersForBothPartners();
  });

  /** One RO per partner, so "no overlap" is a real claim and not a vacuous one. */
  async function seedReleaseOrdersForBothPartners(): Promise<void> {
    const advertiser = await login(app, SEED_USERS.advertiserAdmin);
    const campaign = await prisma.campaign.findFirstOrThrow({
      where: { advertiser: { companyName: 'Sunrise Retail Pvt Ltd' } },
      select: { id: true },
    });
    const editions = await authed(app, advertiser).get('/api/v1/media/publications').expect(200);

    for (const publications of [
      ['Times of India', 'Economic Times'],
      ['Gujarat Samachar', 'Divya Bhaskar'],
    ]) {
      const edition = editions.body.items.find((e: { publicationName: string }) =>
        publications.includes(e.publicationName),
      );

      const booking = await authed(app, advertiser)
        .post('/api/v1/bookings')
        .send({
          campaignId: campaign.id,
          adType: 'DISPLAY',
          colour: 'BW',
          publicationDate: '2027-05-05',
          lines: [{ editionId: edition.id, widthCm: '8', heightCm: '10', position: 'PAGE_3' }],
        })
        .expect(201);

      await authed(app, advertiser)
        .post(`/api/v1/bookings/${booking.body.id}/creative-requests`)
        .send({ source: 'ADVERTISER_UPLOAD' })
        .expect(201);
      const version = await authed(app, advertiser)
        .post(`/api/v1/bookings/${booking.body.id}/creative-versions`)
        .send({
          fileName: 'iso.pdf',
          mimeType: 'application/pdf',
          contentBase64: Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]).toString('base64'),
        })
        .expect(201);
      await authed(app, advertiser)
        .post(`/api/v1/creative-versions/${version.body.id}/decisions`)
        .send({ decision: 'APPROVED' })
        .expect(201);

      await authed(app, adminToken)
        .post(`/api/v1/bookings/${booking.body.id}/release-order`)
        .send({})
        .expect(201);
    }
  }

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  it('denies partners the raw booking list entirely', async () => {
    // A multi-publication booking can span two partners, so its totals cover
    // both. Partners therefore never see raw bookings — only their own Release
    // Orders, which carry just their line items.
    const bennett = await authed(app, bennettToken).get('/api/v1/bookings').expect(200);
    expect(bennett.body.items).toEqual([]);
  });

  it('gives each partner a non-empty order queue (otherwise the test proves nothing)', async () => {
    const bennett = await authed(app, bennettToken).get('/api/v1/partner/orders').expect(200);
    const lok = await authed(app, lokToken).get('/api/v1/partner/orders').expect(200);
    // Both sides must have orders, or "no overlap" is trivially true.
    expect(bennett.body.length).toBeGreaterThan(0);
    expect(lok.body.length).toBeGreaterThan(0);
  });

  it("a partner's order queue contains zero rows belonging to the other partner", async () => {
    const bennett = await authed(app, bennettToken).get('/api/v1/partner/orders').expect(200);
    const lok = await authed(app, lokToken).get('/api/v1/partner/orders').expect(200);

    const bennettIds = new Set<string>(bennett.body.map((o: { id: string }) => o.id));
    const lokIds = new Set<string>(lok.body.map((o: { id: string }) => o.id));
    expect([...bennettIds].filter((id) => lokIds.has(id))).toEqual([]);
  });

  it('returns an authorization error and NO payload for another advertiser\'s booking', async () => {
    const admin = await authed(app, adminToken).get('/api/v1/bookings').expect(200);
    const someBookingId = admin.body.items[0].id as string;

    const res = await authed(app, bennettToken).get(`/api/v1/bookings/${someBookingId}`);

    expect(res.status).toBe(404);
    const body = JSON.stringify(res.body);
    expect(body).not.toContain('sellingPrice');
    expect(body).not.toContain('PRINT-');
    expect(res.body.reference).toBeUndefined();
  });

  it('hides existence: an unauthorised booking is 404, indistinguishable from a missing one', async () => {
    const admin = await authed(app, adminToken).get('/api/v1/bookings').expect(200);
    const real = await authed(app, bennettToken).get(`/api/v1/bookings/${admin.body.items[0].id}`);
    const fake = await authed(app, bennettToken).get(
      '/api/v1/bookings/00000000-0000-4000-8000-000000000000',
    );
    // Same status AND same message — a 403 here would confirm the row exists.
    expect(real.status).toBe(fake.status);
    expect(real.body.message).toBe(fake.body.message);
  });

  it('blocks status-history access across tenants', async () => {
    const admin = await authed(app, adminToken).get('/api/v1/bookings').expect(200);
    const res = await authed(app, bennettToken).get(
      `/api/v1/bookings/${admin.body.items[0].id}/history`,
    );
    expect(res.status).toBe(404);
    expect(Array.isArray(res.body)).toBe(false);
  });

  it('blocks status transitions across tenants', async () => {
    const admin = await authed(app, adminToken).get('/api/v1/bookings').expect(200);
    const res = await authed(app, bennettToken)
      .post(`/api/v1/bookings/${admin.body.items[0].id}/transitions`)
      .send({ to: 'CANCELLED', remarks: 'attempted cross-tenant write' });
    expect(res.status).toBe(404);
  });

  it('scopes by the token, not by anything the caller can supply', async () => {
    // A forged organization id in the body must not widen the caller's scope;
    // forbidNonWhitelisted rejects the unknown property outright.
    const res = await authed(app, bennettToken)
      .post('/api/v1/bookings')
      .send({ organizationId: 'attacker-supplied' });
    expect([400, 403]).toContain(res.status);
  });

  it('portal staff legitimately see across partners', async () => {
    const admin = await authed(app, adminToken).get('/api/v1/bookings').expect(200);
    expect(admin.body.items.length).toBeGreaterThan(0);
  });

  it('rejects an unauthenticated request with 401', async () => {
    const res = await authed(app, 'not-a-real-token').get('/api/v1/bookings');
    expect(res.status).toBe(401);
  });
});

describe('authentication', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('does not distinguish an unknown email from a wrong password', async () => {
    const { default: request } = await import('supertest');
    const unknown = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@nowhere.test', password: SEED_PASSWORD });
    const wrongPassword = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: SEED_USERS.portalAdmin, password: 'WrongPassword123' });

    expect(unknown.status).toBe(401);
    expect(wrongPassword.status).toBe(401);
    // Identical message: differing text turns login into a user-enumeration oracle.
    expect(unknown.body.message).toBe(wrongPassword.body.message);
  });

  it('rotates refresh tokens and rejects a replayed one', async () => {
    const { default: request } = await import('supertest');
    const first = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: SEED_USERS.portalAdmin, password: SEED_PASSWORD })
      .expect(200);

    const used = first.body.refreshToken as string;
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: used })
      .expect(200);

    // Replaying the now-rotated token must fail — that is what makes theft detectable.
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: used })
      .expect(401);
  });
});
