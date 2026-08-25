import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authed, createTestApp, login, SEED_USERS } from './helpers';

/**
 * The full Print journey, end to end (SRS §3.1 → §3.9).
 *
 * Drives one booking from Draft through creative lock, payment, release order,
 * partner confirmation and invoicing — exercising the invariants where they
 * actually meet: I-5 (status engine), I-8 (idempotency), I-9 (locked creative).
 */
/** Minimal but genuine PDF bytes — storage verifies magic bytes (§5.4). */
const PDF_BASE64 = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]).toString('base64');

describe('Print booking lifecycle', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let advertiser: string;
  let admin: string;
  let designer: string;
  let finance: string;
  let partner: string;
  let bookingId: string;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = new PrismaClient();
    advertiser = await login(app, SEED_USERS.advertiserAdmin);
    admin = await login(app, SEED_USERS.portalAdmin);
    designer = await login(app, 'design@admediahub.test');
    finance = await login(app, SEED_USERS.finance);
    partner = await login(app, SEED_USERS.partnerBennett);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  it('creates a multi-publication booking priced by the engine (FR-PRT-02)', async () => {
    const campaign = await prisma.campaign.findFirstOrThrow({
      where: { advertiser: { companyName: 'Sunrise Retail Pvt Ltd' } },
      select: { id: true },
    });
    const editions = await authed(app, advertiser).get('/api/v1/media/publications').expect(200);
    // Both editions must belong to ONE partner: a Release Order addresses a
    // single partner, so a cross-partner booking cannot produce one.
    const bennett = editions.body.items.filter((e: { publicationName: string }) =>
      ['Times of India', 'Economic Times'].includes(e.publicationName),
    );
    const [a, b] = bennett;

    const res = await authed(app, advertiser)
      .post('/api/v1/bookings')
      .send({
        campaignId: campaign.id,
        adType: 'DISPLAY',
        colour: 'FOUR_COLOUR',
        publicationDate: '2026-09-20',
        lines: [
          { editionId: a.id, widthCm: '10', heightCm: '4', position: 'FRONT_PAGE' },
          { editionId: b.id, widthCm: '8', heightCm: '5', position: 'PAGE_3' },
        ],
      })
      .expect(201);

    bookingId = res.body.id;
    expect(res.body.status).toBe('DRAFT');
    expect(Number(res.body.sellingPrice)).toBeGreaterThan(0);
    // Advertiser-facing: no margin (I-2).
    expect(res.body.partnerCost).toBeUndefined();
  });

  it('stores partner cost and margin, visible only to Admin (I-2)', async () => {
    const asAdmin = await authed(app, admin).get(`/api/v1/bookings/${bookingId}`).expect(200);
    expect(Number(asAdmin.body.partnerCost)).toBeGreaterThan(0);
    // portal_margin = selling − partner cost − tax
    const expected =
      Number(asAdmin.body.sellingPrice) -
      Number(asAdmin.body.partnerCost) -
      Number(asAdmin.body.tax);
    expect(Number(asAdmin.body.portalMargin)).toBeCloseTo(expected, 2);
  });

  it('rejects an invalid status jump and writes no history (I-5)', async () => {
    const before = await authed(app, admin).get(`/api/v1/bookings/${bookingId}/history`).expect(200);
    const res = await authed(app, admin)
      .post(`/api/v1/bookings/${bookingId}/transitions`)
      .send({ to: 'SETTLED', remarks: 'illegal jump' });
    expect(res.status).toBe(409);
    const after = await authed(app, admin).get(`/api/v1/bookings/${bookingId}/history`).expect(200);
    // A failed transition must leave the history untouched.
    expect(after.body.length).toBe(before.body.length);
  });

  it('walks the allowed path, appending exactly one history row per transition (I-5)', async () => {
    const path = ['SUBMITTED', 'UNDER_ADMIN_REVIEW', 'CREATIVE_REQUIRED'];
    const before = await authed(app, admin).get(`/api/v1/bookings/${bookingId}/history`).expect(200);
    for (const to of path) {
      await authed(app, admin)
        .post(`/api/v1/bookings/${bookingId}/transitions`)
        .send({ to, remarks: `-> ${to}` })
        .expect(201);
    }
    const after = await authed(app, admin).get(`/api/v1/bookings/${bookingId}/history`).expect(200);
    expect(after.body.length).toBe(before.body.length + path.length);
  });

  it('refuses a Release Order before any creative is locked (I-9)', async () => {
    const res = await authed(app, admin)
      .post(`/api/v1/bookings/${bookingId}/release-order`)
      .send({});
    // Fails loudly rather than publishing unapproved artwork.
    expect([404, 422]).toContain(res.status);
  });

  it('runs the creative loop: brief → draft → revision → approval → Locked', async () => {
    await authed(app, advertiser)
      .post(`/api/v1/bookings/${bookingId}/creative-requests`)
      .send({ source: 'DESIGN_REQUEST', brief: { headline: 'Diwali Sale', cta: 'Visit us' } })
      .expect(201);

    const v1 = await authed(app, designer)
      .post(`/api/v1/bookings/${bookingId}/creative-versions`)
      .send({
        fileName: 'draft-v1.pdf',
        mimeType: 'application/pdf',
        contentBase64: PDF_BASE64,
      })
      .expect(201);
    expect(v1.body.versionNumber).toBe(1);

    // Advertiser asks for a change; the prior version survives (I-3, US-ADV-04).
    await authed(app, advertiser)
      .post(`/api/v1/creative-versions/${v1.body.id}/decisions`)
      .send({ decision: 'REVISION_REQUESTED', comments: 'Make the logo larger' })
      .expect(201);

    const v2 = await authed(app, designer)
      .post(`/api/v1/bookings/${bookingId}/creative-versions`)
      .send({
        fileName: 'draft-v2.pdf',
        mimeType: 'application/pdf',
        contentBase64: PDF_BASE64,
      })
      .expect(201);
    expect(v2.body.versionNumber).toBe(2);

    const approved = await authed(app, advertiser)
      .post(`/api/v1/creative-versions/${v2.body.id}/decisions`)
      .send({ decision: 'APPROVED' })
      .expect(201);
    expect(approved.body.status).toBe('LOCKED');

    const history = await authed(app, advertiser)
      .get(`/api/v1/bookings/${bookingId}/creative-versions`)
      .expect(200);
    // Both versions retained, with the revision comment attached.
    expect(history.body.versions).toHaveLength(2);
    expect(history.body.versions[0].approvals[0].comments).toBe('Make the logo larger');
  });

  it('refuses to modify a locked version — corrections create a new one (I-3)', async () => {
    const history = await authed(app, advertiser)
      .get(`/api/v1/bookings/${bookingId}/creative-versions`)
      .expect(200);
    const locked = history.body.versions.find((v: { status: string }) => v.status === 'LOCKED');
    const res = await authed(app, advertiser)
      .post(`/api/v1/creative-versions/${locked.id}/decisions`)
      .send({ decision: 'REVISION_REQUESTED', comments: 'too late' });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('captures payment idempotently — a replay does not charge twice (I-8)', async () => {
    const booking = await authed(app, advertiser).get(`/api/v1/bookings/${bookingId}`).expect(200);
    const key = `test-idem-${bookingId}`;
    const body = { method: 'UPI', amount: booking.body.sellingPrice, idempotencyKey: key };

    const first = await authed(app, advertiser)
      .post(`/api/v1/bookings/${bookingId}/payments`)
      .send(body)
      .expect(201);
    const replay = await authed(app, advertiser)
      .post(`/api/v1/bookings/${bookingId}/payments`)
      .send(body)
      .expect(201);

    // Same payment returned, not a second one.
    expect(replay.body.id).toBe(first.body.id);
    const all = await authed(app, advertiser)
      .get(`/api/v1/bookings/${bookingId}/payments`)
      .expect(200);
    expect(all.body.filter((p: { reference: string }) => p.reference === first.body.reference)).toHaveLength(1);
  });

  it('rejects a payment whose amount does not match the booking', async () => {
    const res = await authed(app, advertiser)
      .post(`/api/v1/bookings/${bookingId}/payments`)
      .send({ method: 'UPI', amount: '1.00', idempotencyKey: `wrong-${bookingId}` });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('treats a duplicate gateway webhook as a no-op (I-8)', async () => {
    const event = {
      gateway: 'razorpay',
      eventId: `evt_${bookingId}`,
      eventType: 'payment.captured',
      payload: { ok: true },
    };
    const { createHmac } = await import('node:crypto');
    const signature = createHmac('sha256', process.env.PAYMENT_WEBHOOK_SECRET!)
      .update(JSON.stringify(event))
      .digest('hex');

    const { default: request } = await import('supertest');
    const first = await request(app.getHttpServer())
      .post('/api/v1/payments/webhook')
      .set('x-signature', signature)
      .send(event)
      .expect(201);
    const second = await request(app.getHttpServer())
      .post('/api/v1/payments/webhook')
      .set('x-signature', signature)
      .send(event)
      .expect(201);

    expect(first.body.duplicate).toBe(false);
    expect(second.body.duplicate).toBe(true);
    const events = await prisma.paymentEvent.count({ where: { eventId: event.eventId } });
    expect(events).toBe(1);
  });

  it('rejects a webhook with a missing or forged signature (AGENTS.md §8)', async () => {
    const event = {
      gateway: 'razorpay',
      eventId: `evt_forged_${bookingId}`,
      eventType: 'payment.captured',
      payload: { ok: true },
    };
    const { default: request } = await import('supertest');

    const unsigned = await request(app.getHttpServer())
      .post('/api/v1/payments/webhook')
      .send(event);
    expect(unsigned.status).toBe(401);

    const forged = await request(app.getHttpServer())
      .post('/api/v1/payments/webhook')
      .set('x-signature', 'a'.repeat(64))
      .send(event);
    expect(forged.status).toBe(401);

    // Nothing was recorded from either attempt.
    expect(await prisma.paymentEvent.count({ where: { eventId: event.eventId } })).toBe(0);
  });

  it('issues ONE Release Order per partner for a cross-partner booking', async () => {
    // FR-PRT-02 allows a booking to span partners. Each gets their own RO
    // carrying only their line items and their own value (I-2, US-MPT-03).
    const campaign = await prisma.campaign.findFirstOrThrow({
      where: { advertiser: { companyName: 'Sunrise Retail Pvt Ltd' } },
      select: { id: true },
    });
    const editions = await authed(app, advertiser).get('/api/v1/media/publications').expect(200);
    const bennettEd = editions.body.items.find((e: { publicationName: string }) =>
      ['Times of India', 'Economic Times'].includes(e.publicationName),
    );
    const lokEd = editions.body.items.find((e: { publicationName: string }) =>
      ['Gujarat Samachar', 'Divya Bhaskar'].includes(e.publicationName),
    );

    const mixed = await authed(app, advertiser)
      .post('/api/v1/bookings')
      .send({
        campaignId: campaign.id,
        adType: 'DISPLAY',
        colour: 'BW',
        publicationDate: '2026-11-11',
        lines: [
          { editionId: bennettEd.id, widthCm: '5', heightCm: '5' },
          { editionId: lokEd.id, widthCm: '5', heightCm: '5' },
        ],
      })
      .expect(201);
    const mixedId = mixed.body.id as string;

    // Lock a creative so an RO may be generated (I-9).
    await authed(app, advertiser)
      .post(`/api/v1/bookings/${mixedId}/creative-requests`)
      .send({ source: 'ADVERTISER_UPLOAD' })
      .expect(201);
    const version = await authed(app, advertiser)
      .post(`/api/v1/bookings/${mixedId}/creative-versions`)
      .send({
        fileName: 'mixed.pdf',
        mimeType: 'application/pdf',
        contentBase64: PDF_BASE64,
      })
      .expect(201);
    await authed(app, advertiser)
      .post(`/api/v1/creative-versions/${version.body.id}/decisions`)
      .send({ decision: 'APPROVED' })
      .expect(201);

    const res = await authed(app, admin)
      .post(`/api/v1/bookings/${mixedId}/release-order`)
      .send({})
      .expect(201);

    expect(res.body.partnerCount).toBe(2);
    expect(res.body.releaseOrders).toHaveLength(2);

    // Each RO's value is its own partner's share, not the booking total.
    const booking = await authed(app, admin).get(`/api/v1/bookings/${mixedId}`).expect(200);
    const roTotals = res.body.releaseOrders.map((r: { partnerLineTotal: string }) =>
      Number(r.partnerLineTotal),
    );
    for (const total of roTotals) {
      expect(total).toBeLessThan(Number(booking.body.sellingPrice));
    }

    // And each partner sees only their own.
    const bennettTok = await login(app, SEED_USERS.partnerBennett);
    const lokTok = await login(app, SEED_USERS.partnerLok);
    const bennettQueue = await authed(app, bennettTok).get('/api/v1/partner/orders').expect(200);
    const lokQueue = await authed(app, lokTok).get('/api/v1/partner/orders').expect(200);

    const forMixed = (q: { body: { booking: { reference: string } }[] }) =>
      q.body.filter((o) => o.booking.reference === mixed.body.reference);
    expect(forMixed(bennettQueue)).toHaveLength(1);
    expect(forMixed(lokQueue)).toHaveLength(1);
    expect(forMixed(bennettQueue)[0]!.id).not.toBe(forMixed(lokQueue)[0]!.id);

    // Neither queue discloses the booking's combined total.
    for (const q of [bennettQueue, lokQueue]) {
      expect(JSON.stringify(q.body)).not.toContain('sellingPrice');
      expect(JSON.stringify(q.body)).not.toContain('partnerCost');
    }
  });

  it('is idempotent: regenerating returns the existing ROs, not duplicates', async () => {
    const first = await authed(app, admin)
      .post(`/api/v1/bookings/${bookingId}/release-order`)
      .send({});
    const second = await authed(app, admin)
      .post(`/api/v1/bookings/${bookingId}/release-order`)
      .send({});
    // A duplicate RO is a duplicate instruction to a publication.
    expect(second.body.releaseOrders.map((r: { id: string }) => r.id)).toEqual(
      first.body.releaseOrders.map((r: { id: string }) => r.id),
    );
  });

  it('generates a Release Order once creative is locked, referencing that version (I-9)', async () => {
    const res = await authed(app, admin)
      .post(`/api/v1/bookings/${bookingId}/release-order`)
      .send({ specialInstructions: 'Full colour, front page' })
      .expect(201);
    expect(res.body.partnerCount).toBe(1);
    const ro = res.body.releaseOrders[0];
    expect(ro.reference).toMatch(/^RO-2026-\d{5}$/);
    expect(ro.creativeVersion.lockedAt).toBeTruthy();
    expect(ro.creativeVersion.versionNumber).toBe(2);
    expect(Number(ro.partnerLineTotal)).toBeGreaterThan(0);
  });

  it('shows the RO in the owning partner queue only (I-1, FR-MPP-01)', async () => {
    const own = await authed(app, partner).get('/api/v1/partner/orders').expect(200);
    expect(own.body.some((o: { booking: { reference: string } }) => o.booking)).toBe(true);
    // Margin never reaches the partner portal.
    expect(JSON.stringify(own.body)).not.toContain('partnerCost');
    expect(JSON.stringify(own.body)).not.toContain('portalMargin');

    const other = await login(app, SEED_USERS.partnerLok);
    const theirs = await authed(app, other).get('/api/v1/partner/orders').expect(200);
    const ownIds = new Set(own.body.map((o: { id: string }) => o.id));
    expect(theirs.body.filter((o: { id: string }) => ownIds.has(o.id))).toEqual([]);
  });

  it('issues an invoice whose base + GST equals the booking total (US-FIN-01)', async () => {
    const res = await authed(app, finance)
      .post(`/api/v1/bookings/${bookingId}/invoice`)
      .expect(201);
    const base = Number(res.body.baseAmount);
    const gst = Number(res.body.gstAmount);
    expect(base + gst).toBeCloseTo(Number(res.body.totalAmount), 2);
    expect(res.body.status).toBe('ISSUED');
  });

  it('refuses to issue a second invoice for the same booking', async () => {
    const res = await authed(app, finance).post(`/api/v1/bookings/${bookingId}/invoice`);
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('computes commission and withholds the portal cut from non-margin roles (I-2)', async () => {
    const asAdmin = await authed(app, admin)
      .post(`/api/v1/bookings/${bookingId}/commission`)
      .expect(201);
    expect(asAdmin.body.commission).toBeDefined();
    expect(asAdmin.body.partnerPayable).toBeDefined();

    const asFinance = await authed(app, finance)
      .post(`/api/v1/bookings/${bookingId}/commission`)
      .expect(201);
    // Finance settles the partner, so sees payable — but not the portal's cut.
    expect(asFinance.body.partnerPayable).toBeDefined();
    expect(asFinance.body.commission).toBeUndefined();
  });
});
