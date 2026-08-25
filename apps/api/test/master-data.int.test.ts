import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authed, createTestApp, login, SEED_USERS } from './helpers';

/**
 * Master-data administration beyond rate cards (I-10, FR-MST-01).
 *
 * The theme: every one of these values was seeded as a labelled default because
 * the SRS leaves it open, and a default nobody can change is a hard-coded
 * constant with extra steps. The tests that matter are the ones proving a
 * change actually reaches the behaviour it configures.
 */
describe('master data administration', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let admin: string;
  let advertiser: string;
  let editionId: string;
  let partnerId: string;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = new PrismaClient();
    admin = await login(app, SEED_USERS.portalAdmin);
    advertiser = await login(app, SEED_USERS.advertiserAdmin);

    const edition = await prisma.publicationEdition.findFirstOrThrow({ select: { id: true } });
    editionId = edition.id;
    const partner = await prisma.mediaPartner.findFirstOrThrow({ select: { id: true } });
    partnerId = partner.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  describe('access (§4.25.2)', () => {
    it('is closed to everyone but Admin and Owner', async () => {
      const paths = [
        '/api/v1/admin/approval-thresholds',
        '/api/v1/admin/cancellation-bands',
        '/api/v1/admin/sla-targets',
        '/api/v1/admin/portal-policies',
        '/api/v1/admin/ad-sizes',
        '/api/v1/admin/page-profiles',
        '/api/v1/admin/holidays',
        '/api/v1/admin/commission-rules',
        '/api/v1/admin/ad-types',
      ];
      const token = await login(app, SEED_USERS.advertiserAdmin);
      for (const path of paths) {
        const res = await authed(app, token).get(path);
        expect(res.status, `${path} was reachable by an advertiser`).toBe(403);
      }
    });

    it('never exposes a partner-facing user to another partner cost path (I-2)', async () => {
      // Commission rules carry the portal's economics with the partner.
      const partnerToken = await login(app, SEED_USERS.partnerBennett);
      await authed(app, partnerToken).get('/api/v1/admin/commission-rules').expect(403);
    });
  });

  describe('approval thresholds (FR-APR-03, US-ADM-01)', () => {
    const tiers = (top: string) => [
      { minValue: '0', maxValue: '3', approverRole: 'SALES_EXECUTIVE', label: 'Small' },
      { minValue: '3', maxValue: top, approverRole: 'PORTAL_ADMIN', label: 'Medium' },
      { minValue: top, maxValue: null, approverRole: 'PORTAL_OWNER', label: 'Large' },
    ];

    it('replaces the whole tier set for one type', async () => {
      const res = await authed(app, admin)
        .put('/api/v1/admin/approval-thresholds')
        .send({ type: 'DISCOUNT', tiers: tiers('8'), remarks: 'Board sign-off' })
        .expect(200);
      expect(res.body.tierCount).toBe(3);

      const listed = await authed(app, admin).get('/api/v1/admin/approval-thresholds').expect(200);
      const discount = listed.body.filter((t: { type: string }) => t.type === 'DISCOUNT');
      expect(discount).toHaveLength(3);
    });

    it('leaves other approval types untouched', async () => {
      const listed = await authed(app, admin).get('/api/v1/admin/approval-thresholds').expect(200);
      const refund = listed.body.filter((t: { type: string }) => t.type === 'REFUND');
      expect(refund.length).toBeGreaterThan(0);
    });

    it('rejects a gap, because a value in the gap would route to nobody', async () => {
      const res = await authed(app, admin)
        .put('/api/v1/admin/approval-thresholds')
        .send({
          type: 'DISCOUNT',
          tiers: [
            { minValue: '0', maxValue: '5', approverRole: 'SALES_EXECUTIVE', label: 'Small' },
            { minValue: '9', maxValue: null, approverRole: 'PORTAL_OWNER', label: 'Large' },
          ],
        });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/Gap: nothing covers 5 up to 9/);
    });

    it('rejects an overlap, because the first match would win silently', async () => {
      const res = await authed(app, admin)
        .put('/api/v1/admin/approval-thresholds')
        .send({
          type: 'DISCOUNT',
          tiers: [
            { minValue: '0', maxValue: '9', approverRole: 'SALES_EXECUTIVE', label: 'Small' },
            { minValue: '5', maxValue: null, approverRole: 'PORTAL_OWNER', label: 'Large' },
          ],
        });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/Overlap/);
    });

    it('rejects a bounded top tier, which would leave large discounts unapproved', async () => {
      const res = await authed(app, admin)
        .put('/api/v1/admin/approval-thresholds')
        .send({
          type: 'DISCOUNT',
          tiers: [{ minValue: '0', maxValue: '5', approverRole: 'SALES_EXECUTIVE', label: 'Only' }],
        });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/must be unbounded/);
    });

    it('reports every problem at once rather than one per round trip', async () => {
      const res = await authed(app, admin)
        .put('/api/v1/admin/approval-thresholds')
        .send({
          type: 'DISCOUNT',
          tiers: [
            { minValue: '2', maxValue: '5', approverRole: 'SALES_EXECUTIVE', label: 'A' },
            { minValue: '7', maxValue: '9', approverRole: 'PORTAL_ADMIN', label: 'B' },
          ],
        });
      expect(res.status).toBe(422);
      // Does not start at 0, has a gap, and has a bounded top.
      expect(res.body.message.match(/row \d+:/g)?.length).toBeGreaterThanOrEqual(3);
    });

    it('changes where a new request routes, without moving one already raised', async () => {
      // 6% routes to PORTAL_ADMIN under the tiers set above (3–8).
      const before = await authed(app, admin)
        .put('/api/v1/admin/approval-thresholds')
        .send({ type: 'DISCOUNT', tiers: tiers('8') })
        .expect(200);
      expect(before.body.tierCount).toBe(3);

      const booking = await prisma.campaignBooking.findFirstOrThrow({ select: { id: true } });
      const raised = await authed(app, admin)
        .post('/api/v1/approvals')
        .send({ type: 'DISCOUNT', bookingId: booking.id, value: '6' })
        .expect(201);
      expect(raised.body.requiredRole).toBe('PORTAL_ADMIN');

      // Now make 6% a PORTAL_OWNER decision.
      await authed(app, admin)
        .put('/api/v1/admin/approval-thresholds')
        .send({ type: 'DISCOUNT', tiers: tiers('4') })
        .expect(200);

      const after = await authed(app, admin)
        .post('/api/v1/approvals')
        .send({ type: 'DISCOUNT', bookingId: booking.id, value: '6' })
        .expect(201);
      expect(after.body.requiredRole).toBe('PORTAL_OWNER');

      // The in-flight request keeps the approver it was raised against —
      // a tier change must not quietly downgrade who has to sign it off.
      const original = await prisma.approvalRequest.findUniqueOrThrow({
        where: { id: raised.body.id },
      });
      expect(original.requiredRole).toBe('PORTAL_ADMIN');
    });

    it('writes an audit row with the tiers that were replaced (I-6)', async () => {
      const audit = await prisma.auditLog.findFirst({
        where: { entityType: 'approval_threshold' },
        orderBy: { performedAt: 'desc' },
      });
      expect(audit?.action).toBe('approval_thresholds_replaced');
      expect(JSON.stringify(audit?.oldValue)).toContain('approverRole');
    });
  });

  describe('cancellation bands (FR-CAN-01)', () => {
    it('rejects a percentage above 100', async () => {
      const res = await authed(app, admin)
        .put('/api/v1/admin/cancellation-bands')
        .send({
          bands: [{ minDaysBefore: 0, maxDaysBefore: null, percentage: '5000' }],
        });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/above 100%/);
    });

    it('replaces the portal default and applies it to a new quote', async () => {
      const booking = await prisma.campaignBooking.findFirstOrThrow({
        where: { status: { notIn: ['CANCELLED', 'REFUNDED'] } },
        select: { id: true },
      });

      await authed(app, admin)
        .put('/api/v1/admin/cancellation-bands')
        .send({
          bands: [{ minDaysBefore: 0, maxDaysBefore: null, percentage: '40' }],
          remarks: 'Flat 40% pending board approval',
        })
        .expect(200);

      const quote = await authed(app, advertiser)
        .get(`/api/v1/bookings/${booking.id}/cancellation-quote`)
        .expect(200);

      // A single unbounded band means 40% applies whatever the notice period,
      // and the quote names the band it used so the number is explicable.
      expect(quote.body.appliedBand).toMatch(/0\+ days before publication @ 40/);
      const gross = Number(quote.body.grossAmount);
      expect(Number(quote.body.mediaCancellationCharge)).toBeCloseTo(gross * 0.4, 2);
    });

    it('scopes an override to one partner without touching the default', async () => {
      await authed(app, admin)
        .put('/api/v1/admin/cancellation-bands')
        .send({
          mediaPartnerId: partnerId,
          bands: [{ minDaysBefore: 0, maxDaysBefore: null, percentage: '15' }],
        })
        .expect(200);

      const listed = await authed(app, admin).get('/api/v1/admin/cancellation-bands').expect(200);
      const portalDefault = listed.body.filter(
        (b: { mediaPartnerId: string | null }) => b.mediaPartnerId === null,
      );
      const override = listed.body.filter(
        (b: { mediaPartnerId: string | null }) => b.mediaPartnerId === partnerId,
      );
      expect(portalDefault).toHaveLength(1);
      expect(override).toHaveLength(1);
      expect(override[0].percentage).toBe('15.0000');
    });

    it('404s on an unknown partner rather than creating orphan bands', async () => {
      const res = await authed(app, admin)
        .put('/api/v1/admin/cancellation-bands')
        .send({
          mediaPartnerId: '00000000-0000-4000-8000-000000000000',
          bands: [{ minDaysBefore: 0, maxDaysBefore: null, percentage: '10' }],
        });
      expect(res.status).toBe(404);
    });
  });

  describe('portal policies', () => {
    it('changes the portal cancellation fee', async () => {
      await authed(app, admin)
        .post('/api/v1/admin/portal-policies')
        .send({
          key: 'CANCELLATION_FEE_PERCENT',
          value: '3.5',
          label: 'Portal cancellation fee, 3.5% [ratified]',
        })
        .expect(201);

      const listed = await authed(app, admin).get('/api/v1/admin/portal-policies').expect(200);
      const fee = listed.body.find((p: { key: string }) => p.key === 'CANCELLATION_FEE_PERCENT');
      expect(fee.value).toBe('3.5000');
      expect(fee.label).toMatch(/ratified/);
    });

    it('rejects a percentage policy above 100', async () => {
      const res = await authed(app, admin).post('/api/v1/admin/portal-policies').send({
        key: 'CANCELLATION_FEE_PERCENT',
        value: '350',
        label: 'oops',
      });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/above 100%/);
    });
  });

  describe('SLA targets (FR-TSK-02)', () => {
    it('changes a target and shows it in the list', async () => {
      await authed(app, admin)
        .post('/api/v1/admin/sla-targets')
        .send({
          taskType: 'ADMIN_REVIEW',
          team: 'BOOKING',
          targetHours: 6,
          amberAtRatio: '0.5',
        })
        .expect(201);

      const listed = await authed(app, admin).get('/api/v1/admin/sla-targets').expect(200);
      const review = listed.body.find((t: { taskType: string }) => t.taskType === 'ADMIN_REVIEW');
      expect(review.targetHours).toBe(6);
      expect(review.amberAtRatio).toBe('0.50');
    });

    it('creates a target for a task type that has none', async () => {
      await authed(app, admin)
        .post('/api/v1/admin/sla-targets')
        .send({
          taskType: 'PROOF_CHECK',
          team: 'MEDIA_COORDINATION',
          targetHours: 12,
          amberAtRatio: '0.75',
        })
        .expect(201);

      const created = await prisma.slaTarget.findUnique({ where: { taskType: 'PROOF_CHECK' } });
      expect(created?.targetHours).toBe(12);
    });

    it('rejects an amber ratio outside 0..1', async () => {
      const res = await authed(app, admin).post('/api/v1/admin/sla-targets').send({
        taskType: 'ADMIN_REVIEW',
        team: 'BOOKING',
        targetHours: 6,
        amberAtRatio: '7',
      });
      expect(res.status).toBe(400);
    });
  });

  describe('commission rules (FR-COM-01)', () => {
    it('requires slabs for the SLAB model', async () => {
      const res = await authed(app, admin).post('/api/v1/admin/commission-rules').send({
        mediaPartnerId: partnerId,
        model: 'SLAB',
        value: '0',
        effectiveFrom: '2026-01-01',
      });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/requires at least one slab/);
    });

    it('rejects slabs on a model that does not use them', async () => {
      const res = await authed(app, admin)
        .post('/api/v1/admin/commission-rules')
        .send({
          mediaPartnerId: partnerId,
          model: 'PERCENTAGE',
          value: '10',
          effectiveFrom: '2026-01-01',
          slabs: [{ minAmount: '0', maxAmount: null, percentage: '10' }],
        });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/slabs apply only to the SLAB model/);
    });

    it('rejects a slab set with a gap', async () => {
      const res = await authed(app, admin)
        .post('/api/v1/admin/commission-rules')
        .send({
          mediaPartnerId: partnerId,
          model: 'SLAB',
          value: '0',
          effectiveFrom: '2026-01-01',
          slabs: [
            { minAmount: '0', maxAmount: '50000', percentage: '10' },
            { minAmount: '90000', maxAmount: null, percentage: '15' },
          ],
        });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/Gap: nothing covers 50000 up to 90000/);
    });

    it('rejects a percentage commission above 100', async () => {
      const res = await authed(app, admin).post('/api/v1/admin/commission-rules').send({
        mediaPartnerId: partnerId,
        model: 'PERCENTAGE',
        value: '150',
        effectiveFrom: '2026-01-01',
      });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/above 100%/);
    });

    it('does not apply the percentage ceiling to a FIXED amount in rupees', async () => {
      // ₹2,500 per booking is ordinary; rejecting it as "above 100%" would be
      // reading a rupee amount as a percentage.
      await authed(app, admin)
        .post('/api/v1/admin/commission-rules')
        .send({
          mediaPartnerId: partnerId,
          model: 'FIXED',
          value: '2500',
          effectiveFrom: '2026-02-01',
        })
        .expect(201);
    });

    it('accepts MARGIN, which ignores the value entirely', async () => {
      // The portal keeps the whole selling-to-procurement spread, so there is
      // no rate to validate.
      await authed(app, admin)
        .post('/api/v1/admin/commission-rules')
        .send({
          mediaPartnerId: partnerId,
          model: 'MARGIN',
          value: '0',
          effectiveFrom: '2026-03-01',
        })
        .expect(201);
    });

    it('supersedes the previous rule without deleting it (I-3)', async () => {
      const before = await prisma.commissionRule.findFirstOrThrow({
        where: { mediaPartnerId: partnerId, isActive: true },
        orderBy: { effectiveFrom: 'desc' },
        select: { id: true, value: true },
      });

      const res = await authed(app, admin)
        .post('/api/v1/admin/commission-rules')
        .send({
          mediaPartnerId: partnerId,
          model: 'PERCENTAGE',
          value: '14',
          effectiveFrom: '2026-07-01',
          remarks: 'Renegotiated',
        })
        .expect(201);
      expect(res.body.supersedes).toBe(before.id);

      // The old rule survives, deactivated. Commissions already computed point
      // at it, and a settlement nobody can explain is worse than a stale row.
      const old = await prisma.commissionRule.findUniqueOrThrow({ where: { id: before.id } });
      expect(old.isActive).toBe(false);
      expect(old.value.toFixed(4)).toBe(before.value.toFixed(4));

      const active = await prisma.commissionRule.findMany({
        where: { mediaPartnerId: partnerId, isActive: true },
      });
      expect(active).toHaveLength(1);
      expect(active[0]?.value.toFixed(2)).toBe('14.00');
    });
  });

  describe('ad sizes (FR-PRT-03, SRS GAP)', () => {
    it('replaces a placeholder preset with a real one', async () => {
      await authed(app, admin)
        .post('/api/v1/admin/ad-sizes')
        .send({
          code: 'QUARTER_PAGE',
          label: 'Quarter page',
          widthCm: '16',
          heightCm: '24',
        })
        .expect(201);

      const listed = await authed(app, advertiser).get('/api/v1/ad-sizes').expect(200);
      const quarter = listed.body.find((s: { code: string }) => s.code === 'QUARTER_PAGE');
      expect(quarter.label).toBe('Quarter page');
      expect(quarter.heightCm).toBe('24.00');
    });

    it('retires a preset without deleting it', async () => {
      await authed(app, admin)
        .post('/api/v1/admin/ad-sizes')
        .send({
          code: 'CLASSIFIED_2X5',
          label: 'Retired',
          widthCm: '8',
          heightCm: '5',
          isActive: false,
        })
        .expect(201);

      const listed = await authed(app, advertiser).get('/api/v1/ad-sizes').expect(200);
      expect(listed.body.some((s: { code: string }) => s.code === 'CLASSIFIED_2X5')).toBe(false);
      expect(await prisma.adSize.findUnique({ where: { code: 'CLASSIFIED_2X5' } })).not.toBeNull();
    });

    it('does not restate a booking made under the old preset', async () => {
      // Bookings store their own dimensions, so a preset is a shortcut and
      // never a retroactive constraint.
      const item = await prisma.bookingItem.findFirstOrThrow({
        select: { widthCm: true, heightCm: true },
      });
      expect(Number(item.widthCm)).toBeGreaterThan(0);
      expect(Number(item.heightCm)).toBeGreaterThan(0);
    });
  });

  describe('page geometry (FR-PRT-03, SRS GAP)', () => {
    it('reports the capacity each geometry implies', async () => {
      const res = await authed(app, admin).get('/api/v1/admin/page-profiles').expect(200);
      const row = res.body.find((r: { editionId: string }) => r.editionId === editionId);
      // Seeded 8 columns x 50 cm.
      expect(row.pageCapacityCcm).toBe('400.00');
    });

    it('recomputes already-created future inventory, not just new dates', async () => {
      const date = '2028-03-01';
      const campaign = await prisma.campaign.findFirstOrThrow({
        where: { advertiser: { companyName: 'Sunrise Retail Pvt Ltd' } },
        select: { id: true },
      });

      // Create an inventory row under the current geometry.
      const booking = await authed(app, advertiser)
        .post('/api/v1/bookings')
        .send({
          campaignId: campaign.id,
          adType: 'DISPLAY',
          colour: 'BW',
          publicationDate: date,
          lines: [{ editionId, widthCm: '8', heightCm: '10', position: 'PAGE_3' }],
        })
        .expect(201);
      await authed(app, admin)
        .post(`/api/v1/bookings/${booking.body.id}/transitions`)
        .send({ to: 'SUBMITTED' })
        .expect(201);

      const before = await prisma.pageInventory.findFirstOrThrow({
        where: { editionId, positionCode: 'PAGE_3', publicationDate: new Date(date) },
      });
      expect(before.capacityCcm.toFixed(2)).toBe('400.00');

      await authed(app, admin)
        .put(`/api/v1/admin/page-profiles/${editionId}`)
        .send({ columnsPerPage: 8, columnWidthCm: '4', pageHeightCm: '60' })
        .expect(200);

      // Without the recompute this row would still say 400 and the extra
      // 10 cm of depth would be unsellable on every date already touched.
      const after = await prisma.pageInventory.findUniqueOrThrow({ where: { id: before.id } });
      expect(after.capacityCcm.toFixed(2)).toBe('480.00');
      expect(after.bookedCcm.toFixed(2)).toBe(before.bookedCcm.toFixed(2));
    });

    it('refuses a geometry that would oversell a date already booked', async () => {
      const res = await authed(app, admin)
        .put(`/api/v1/admin/page-profiles/${editionId}`)
        .send({ columnsPerPage: 1, columnWidthCm: '4', pageHeightCm: '1' });
      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/would exceed the new capacity/);
      expect(res.body.message).toMatch(/column-cm booked/);
    });

    it('404s on an unknown edition', async () => {
      const res = await authed(app, admin)
        .put('/api/v1/admin/page-profiles/00000000-0000-4000-8000-000000000000')
        .send({ columnsPerPage: 8, columnWidthCm: '4', pageHeightCm: '50' });
      expect(res.status).toBe(404);
    });
  });

  describe('holidays and blocked dates (FR-PRT-05)', () => {
    it('blocks a date and stops it being booked', async () => {
      const date = '2028-10-02';
      await authed(app, admin)
        .post('/api/v1/admin/holidays')
        .send({ date, name: 'Gandhi Jayanti', isBlocked: true })
        .expect(201);

      const campaign = await prisma.campaign.findFirstOrThrow({
        where: { advertiser: { companyName: 'Sunrise Retail Pvt Ltd' } },
        select: { id: true },
      });
      const res = await authed(app, advertiser)
        .post('/api/v1/bookings')
        .send({
          campaignId: campaign.id,
          adType: 'DISPLAY',
          colour: 'BW',
          publicationDate: date,
          lines: [{ editionId, widthCm: '8', heightCm: '10', position: 'PAGE_3' }],
        });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/not available for booking/);
    });

    it('refuses to block a date that is already sold', async () => {
      // 2028-03-01 has the live booking created above. Blocking it would leave
      // that booking pointing at a date the system says cannot be booked.
      const res = await authed(app, admin)
        .post('/api/v1/admin/holidays')
        .send({ date: '2028-03-01', name: 'Invented holiday', isBlocked: true });
      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/live booking\(s\) already exist/);
    });

    it('allows an unblocked holiday on a sold date, since it only annotates it', async () => {
      await authed(app, admin)
        .post('/api/v1/admin/holidays')
        .send({ date: '2028-03-01', name: 'Local festival', isBlocked: false })
        .expect(201);
    });

    it('unblocks a date by updating the existing entry', async () => {
      await authed(app, admin)
        .post('/api/v1/admin/holidays')
        .send({ date: '2028-10-02', name: 'Gandhi Jayanti', isBlocked: false })
        .expect(201);

      const rows = await prisma.holiday.findMany({ where: { name: 'Gandhi Jayanti' } });
      expect(rows).toHaveLength(1);
      expect(rows[0]?.isBlocked).toBe(false);
    });

    it('deletes a holiday and audits what was removed', async () => {
      const holiday = await prisma.holiday.findFirstOrThrow({ where: { name: 'Local festival' } });
      await authed(app, admin).delete(`/api/v1/admin/holidays/${holiday.id}`).expect(200);

      expect(await prisma.holiday.findUnique({ where: { id: holiday.id } })).toBeNull();
      const audit = await prisma.auditLog.findFirst({
        where: { entityType: 'holiday', action: 'holiday_deleted' },
        orderBy: { performedAt: 'desc' },
      });
      expect(JSON.stringify(audit?.oldValue)).toContain('Local festival');
    });

    it('404s deleting a holiday that does not exist', async () => {
      const res = await authed(app, admin).delete(
        '/api/v1/admin/holidays/00000000-0000-4000-8000-000000000000',
      );
      expect(res.status).toBe(404);
    });
  });

  describe('ad types (FR-PRT-03)', () => {
    it('relabels a type and reports how many bookings depend on it', async () => {
      const listed = await authed(app, admin).get('/api/v1/admin/ad-types').expect(200);
      const display = listed.body.find((t: { code: string }) => t.code === 'DISPLAY');
      expect(display.bookingsUsingThisType).toBeGreaterThan(0);

      await authed(app, admin)
        .put(`/api/v1/admin/ad-types/${display.id}`)
        .send({ label: 'Display advertisement', isActive: true })
        .expect(200);

      const after = await prisma.adType.findUniqueOrThrow({ where: { id: display.id } });
      expect(after.label).toBe('Display advertisement');
    });

    it('deactivates rather than deletes, so history keeps its label', async () => {
      const listed = await authed(app, admin).get('/api/v1/admin/ad-types').expect(200);
      const tender = listed.body.find((t: { code: string }) => t.code === 'TENDER');

      await authed(app, admin)
        .put(`/api/v1/admin/ad-types/${tender.id}`)
        .send({ label: tender.label, isActive: false })
        .expect(200);

      const after = await prisma.adType.findUniqueOrThrow({ where: { id: tender.id } });
      expect(after.isActive).toBe(false);
      expect(after.label).toBe(tender.label);
    });
  });

  describe('the change log', () => {
    it('shows every master-data entity that was touched, with who touched it', async () => {
      const res = await authed(app, admin).get('/api/v1/admin/changes').expect(200);
      const entities = new Set(res.body.map((r: { entityType: string }) => r.entityType));
      for (const expected of [
        'approval_threshold',
        'cancellation_band',
        'commission_rule',
        'sla_target',
        'portal_policy',
        'ad_size',
        'page_profile',
        'holiday',
        'ad_type',
      ]) {
        expect(entities.has(expected), `${expected} missing from the change log`).toBe(true);
      }
      expect(res.body[0].performedBy.fullName).toBeTruthy();
    });
  });
});
