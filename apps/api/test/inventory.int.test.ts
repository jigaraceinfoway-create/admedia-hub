import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authed, createTestApp, login, SEED_USERS } from './helpers';

/**
 * Print inventory in column-centimetres (FR-PRT-03/05/06).
 *
 * The headline case: once a full page is sold, nothing else can go on it.
 */
describe('print inventory', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let advertiser: string;
  let admin: string;
  let campaignId: string;
  let editionId: string;

  /** Far enough out that the submission cut-off has not passed. */
  const FUTURE_DATE = '2027-06-15';

  async function createBooking(
    lines: { widthCm: string; heightCm: string; position: string }[],
    date = FUTURE_DATE,
  ) {
    return authed(app, advertiser)
      .post('/api/v1/bookings')
      .send({
        campaignId,
        adType: 'DISPLAY',
        colour: 'BW',
        publicationDate: date,
        lines: lines.map((l) => ({ editionId, ...l })),
      });
  }

  async function submit(bookingId: string) {
    return authed(app, admin)
      .post(`/api/v1/bookings/${bookingId}/transitions`)
      .send({ to: 'SUBMITTED' });
  }

  beforeAll(async () => {
    app = await createTestApp();
    prisma = new PrismaClient();
    advertiser = await login(app, SEED_USERS.advertiserAdmin);
    admin = await login(app, SEED_USERS.portalAdmin);

    const campaign = await prisma.campaign.findFirstOrThrow({
      where: { advertiser: { companyName: 'Sunrise Retail Pvt Ltd' } },
      select: { id: true },
    });
    campaignId = campaign.id;
    const edition = await prisma.publicationEdition.findFirstOrThrow({ select: { id: true } });
    editionId = edition.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('standard sizes (FR-PRT-03)', () => {
    it('exposes presets alongside custom entry, flagged as unconfirmed', async () => {
      const res = await authed(app, advertiser).get('/api/v1/ad-sizes').expect(200);
      expect(res.body.length).toBeGreaterThan(0);
      const full = res.body.find((s: { code: string }) => s.code === 'FULL_PAGE');
      expect(full.isFullPage).toBe(true);
      // The placeholder status must be visible, not buried in a comment.
      expect(full.label).toMatch(/UNCONFIRMED/);
    });
  });

  describe('availability is readable before committing', () => {
    it('reports remaining space without consuming any', async () => {
      const body = {
        lines: [{ editionId, widthCm: '8', heightCm: '10', position: 'PAGE_3' }],
        publicationDate: FUTURE_DATE,
      };
      const first = await authed(app, advertiser)
        .post('/api/v1/inventory/availability')
        .send(body)
        .expect(201);
      const second = await authed(app, advertiser)
        .post('/api/v1/inventory/availability')
        .send(body)
        .expect(201);

      expect(first.body.lines[0].fits).toBe(true);
      // 2 columns x 10 cm = 20 ccm
      expect(first.body.lines[0].requiredCcm).toBe('20.00');
      // A read must not consume inventory.
      expect(second.body.lines[0].remainingCcm).toBe(first.body.lines[0].remainingCcm);
    });
  });

  describe('the full-page conflict', () => {
    it('blocks every other ad on a page once a full page is submitted', async () => {
      const date = '2027-07-01';

      // A full page: 8 columns x 4 cm = 32 cm wide, the whole 50 cm depth.
      const fullPage = await createBooking(
        [{ widthCm: '32', heightCm: '50', position: 'FRONT_PAGE' }],
        date,
      );
      expect(fullPage.status).toBe(201);

      // Space is only consumed on submit, so a second booking can still be
      // *created* until the first commits.
      expect(await submit(fullPage.body.id)).toMatchObject({ status: 201 });

      const inventory = await prisma.pageInventory.findFirstOrThrow({
        where: { editionId, positionCode: 'FRONT_PAGE', publicationDate: new Date(date) },
      });
      expect(inventory.bookedCcm.toFixed(2)).toBe(inventory.capacityCcm.toFixed(2));

      // Now even the smallest ad on that page must fail.
      const tiny = await createBooking(
        [{ widthCm: '4', heightCm: '2', position: 'FRONT_PAGE' }],
        date,
      );
      expect(tiny.status).toBe(409);
      expect(tiny.body.message).toMatch(/has 0.00 column-cm left/);
    });

    it('leaves other positions on the same date untouched', async () => {
      // The front page being sold out says nothing about page 3.
      const res = await createBooking(
        [{ widthCm: '8', heightCm: '10', position: 'PAGE_3' }],
        '2027-07-01',
      );
      expect(res.status).toBe(201);
    });

    it('leaves the same position on other dates untouched', async () => {
      const res = await createBooking(
        [{ widthCm: '32', heightCm: '50', position: 'FRONT_PAGE' }],
        '2027-07-02',
      );
      expect(res.status).toBe(201);
    });
  });

  describe('partial consumption', () => {
    it('accumulates bookings until the page is exhausted, then refuses', async () => {
      const date = '2027-08-01';
      const position = 'BACK_PAGE';

      // Capacity is 8 x 50 = 400 ccm. Each of these takes 8 col x 25 cm = 200.
      const first = await createBooking([{ widthCm: '32', heightCm: '25', position }], date);
      expect(first.status).toBe(201);
      await submit(first.body.id);

      const second = await createBooking([{ widthCm: '32', heightCm: '25', position }], date);
      expect(second.status).toBe(201);
      await submit(second.body.id);

      const row = await prisma.pageInventory.findFirstOrThrow({
        where: { editionId, positionCode: position, publicationDate: new Date(date) },
      });
      expect(row.bookedCcm.toFixed(2)).toBe('400.00');

      const third = await createBooking([{ widthCm: '4', heightCm: '1', position }], date);
      expect(third.status).toBe(409);
    });

    it('charges whole columns — a partial column is unsellable', async () => {
      const res = await authed(app, advertiser)
        .post('/api/v1/inventory/availability')
        .send({
          // 9 cm on a 4 cm grid is 3 columns, not 2.25.
          lines: [{ editionId, widthCm: '9', heightCm: '10', position: 'PAGE_3' }],
          publicationDate: FUTURE_DATE,
        })
        .expect(201);
      expect(res.body.lines[0].requiredCcm).toBe('30.00');
    });
  });

  describe('cancellation returns the space', () => {
    it('frees inventory so the page can be sold again', async () => {
      const date = '2027-09-01';
      const position = 'FRONT_PAGE';

      const booking = await createBooking([{ widthCm: '32', heightCm: '50', position }], date);
      await submit(booking.body.id);

      const blocked = await createBooking([{ widthCm: '4', heightCm: '2', position }], date);
      expect(blocked.status).toBe(409);

      await authed(app, admin)
        .post(`/api/v1/bookings/${booking.body.id}/transitions`)
        .send({ to: 'CANCELLED', remarks: 'freeing the page' })
        .expect(201);

      const row = await prisma.pageInventory.findFirstOrThrow({
        where: { editionId, positionCode: position, publicationDate: new Date(date) },
      });
      expect(row.bookedCcm.toFixed(2)).toBe('0.00');

      const retry = await createBooking([{ widthCm: '4', heightCm: '2', position }], date);
      expect(retry.status).toBe(201);
    });
  });

  describe('ads that can never be placed', () => {
    it('rejects an ad wider than the page, distinctly from "page full"', async () => {
      const res = await createBooking(
        [{ widthCm: '40', heightCm: '10', position: 'PAGE_3' }],
        '2027-10-01',
      );
      // 422, not 409: no date or position would help, so the message must not
      // suggest trying another one.
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/cannot fit the page/);
    });

    it('rejects an ad taller than the page', async () => {
      const res = await createBooking(
        [{ widthCm: '8', heightCm: '60', position: 'PAGE_3' }],
        '2027-10-01',
      );
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/exceeds the page height/);
    });
  });

  describe('cut-off and blocked dates', () => {
    it('refuses a date whose submission cut-off has passed, and suggests the next (FR-PRT-06)', async () => {
      const res = await createBooking(
        [{ widthCm: '8', heightCm: '10', position: 'PAGE_3' }],
        '2020-01-01',
      );
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/cut-off for this date passed/);
      expect(res.body.message).toMatch(/next date you can book/);
    });

    it('refuses a blocked date (FR-PRT-05)', async () => {
      const blocked = await prisma.holiday.findFirstOrThrow({ where: { isBlocked: true } });
      const iso = blocked.date.toISOString().slice(0, 10);
      const res = await createBooking(
        [{ widthCm: '8', heightCm: '10', position: 'PAGE_3' }],
        iso,
      );
      // Either reason is correct for a past blocked date; both are 422 and both
      // name why the date cannot be used.
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/not available for booking|cut-off/);
    });
  });

  describe('overselling is impossible, not merely unlikely', () => {
    it('lets only one of two concurrent submissions take the last space', async () => {
      const date = '2027-11-11';
      const position = 'FRONT_PAGE';

      // Two bookings, each needing more than half the page, created before
      // either commits — so both pass the create-time availability check.
      const a = await createBooking([{ widthCm: '32', heightCm: '30', position }], date);
      const b = await createBooking([{ widthCm: '32', heightCm: '30', position }], date);
      expect(a.status).toBe(201);
      expect(b.status).toBe(201);

      const [ra, rb] = await Promise.allSettled([submit(a.body.id), submit(b.body.id)]);
      const codes = [ra, rb].map((r) =>
        r.status === 'fulfilled' ? (r.value as { status: number }).status : 0,
      );

      // Exactly one succeeds; the other is refused rather than overselling.
      expect(codes.filter((c) => c === 201)).toHaveLength(1);

      const row = await prisma.pageInventory.findFirstOrThrow({
        where: { editionId, positionCode: position, publicationDate: new Date(date) },
      });
      expect(Number(row.bookedCcm)).toBeLessThanOrEqual(Number(row.capacityCcm));
    });

    it('has a database constraint backing the application check', async () => {
      const row = await prisma.pageInventory.findFirstOrThrow();
      await expect(
        prisma.pageInventory.update({
          where: { id: row.id },
          data: { bookedCcm: Number(row.capacityCcm) + 1 },
        }),
      ).rejects.toThrow();
    });
  });
});
