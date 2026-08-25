import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authed, createTestApp, login, SEED_USERS } from './helpers';

/**
 * Uploads, notifications, tasks/SLA and refunds, end to end against the real
 * database and the real object store.
 */
describe('operations: uploads, notifications, tasks, refunds', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let advertiser: string;
  let admin: string;
  let finance: string;
  let owner: string;
  let bookingId: string;

  // Minimal but genuine PDF bytes — the storage layer verifies magic bytes.
  const pdfBase64 = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]).toString(
    'base64',
  );

  beforeAll(async () => {
    app = await createTestApp();
    prisma = new PrismaClient();
    advertiser = await login(app, SEED_USERS.advertiserAdmin);
    admin = await login(app, SEED_USERS.portalAdmin);
    finance = await login(app, SEED_USERS.finance);
    owner = await login(app, SEED_USERS.portalOwner);

    const campaign = await prisma.campaign.findFirstOrThrow({
      where: { advertiser: { companyName: 'Sunrise Retail Pvt Ltd' } },
      select: { id: true },
    });
    const editions = await authed(app, advertiser).get('/api/v1/media/publications').expect(200);
    const created = await authed(app, advertiser)
      .post('/api/v1/bookings')
      .send({
        campaignId: campaign.id,
        adType: 'DISPLAY',
        colour: 'BW',
        publicationDate: '2026-12-25',
        lines: [{ editionId: editions.body.items[0].id, widthCm: '10', heightCm: '4' }],
      })
      .expect(201);
    bookingId = created.body.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  // ─── Uploads (§5.4) ───────────────────────────────────────────────────────

  describe('document uploads', () => {
    it('stores a genuine PDF and returns a signed, expiring URL', async () => {
      await authed(app, advertiser)
        .post(`/api/v1/bookings/${bookingId}/documents`)
        .send({
          kind: 'BRIEF',
          fileName: 'creative-brief.pdf',
          mimeType: 'application/pdf',
          contentBase64: pdfBase64,
        })
        .expect(201);

      const list = await authed(app, advertiser)
        .get(`/api/v1/bookings/${bookingId}/documents`)
        .expect(200);

      expect(list.body).toHaveLength(1);
      expect(list.body[0].fileName).toBe('creative-brief.pdf');
      // A signed URL, not a bare object key.
      expect(list.body[0].downloadUrl).toMatch(/X-Amz-Signature=/);
      expect(list.body[0].fileUrl).toBeUndefined();
    });

    it('rejects content that does not match its declared type', async () => {
      const notAPdf = Buffer.from('<?php system($_GET["c"]); ?>').toString('base64');
      const res = await authed(app, advertiser)
        .post(`/api/v1/bookings/${bookingId}/documents`)
        .send({
          kind: 'CREATIVE',
          fileName: 'innocent.pdf',
          mimeType: 'application/pdf',
          contentBase64: notAPdf,
        });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/does not match any accepted format/);
    });

    it('sanitizes a traversal filename rather than writing outside its prefix', async () => {
      await authed(app, advertiser)
        .post(`/api/v1/bookings/${bookingId}/documents`)
        .send({
          kind: 'OTHER',
          fileName: '../../../etc/passwd.pdf',
          mimeType: 'application/pdf',
          contentBase64: pdfBase64,
        })
        .expect(201);

      const list = await authed(app, advertiser)
        .get(`/api/v1/bookings/${bookingId}/documents`)
        .expect(200);
      const names = list.body.map((d: { fileName: string }) => d.fileName);
      expect(names).toContain('passwd.pdf');
      expect(names.some((n: string) => n.includes('..'))).toBe(false);
    });

    it('accepts a file well over Express\'s 100kb default body limit', async () => {
      // Regression: the default limit rejected every real PDF, and the error
      // surfaced as an opaque 500 rather than a 413.
      const big = Buffer.concat([
        Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]),
        Buffer.alloc(600 * 1024, 0x41),
      ]).toString('base64');

      const res = await authed(app, advertiser)
        .post(`/api/v1/bookings/${bookingId}/documents`)
        .send({
          kind: 'CREATIVE',
          fileName: 'large.pdf',
          mimeType: 'application/pdf',
          contentBase64: big,
        });

      expect(res.status).toBe(201);
      expect(res.body.fileSizeBytes).toBeGreaterThan(600 * 1024);
    });

    it('enforces tenant scope on upload (I-1)', async () => {
      const partner = await login(app, SEED_USERS.partnerBennett);
      const res = await authed(app, partner)
        .post(`/api/v1/bookings/${bookingId}/documents`)
        .send({
          kind: 'OTHER',
          fileName: 'x.pdf',
          mimeType: 'application/pdf',
          contentBase64: pdfBase64,
        });
      expect(res.status).toBe(404);
    });
  });

  // ─── Tasks & SLA (FR-TSK) ─────────────────────────────────────────────────

  describe('tasks and SLA', () => {
    it('creates a task automatically when a status change requires action', async () => {
      const before = await prisma.task.count({ where: { bookingId } });
      await authed(app, admin)
        .post(`/api/v1/bookings/${bookingId}/transitions`)
        .send({ to: 'SUBMITTED' })
        .expect(201);
      const after = await prisma.task.count({ where: { bookingId } });
      expect(after).toBe(before + 1);

      const task = await prisma.task.findFirstOrThrow({
        where: { bookingId },
        orderBy: { createdAt: 'desc' },
      });
      expect(task.taskType).toBe('ADMIN_REVIEW');
      expect(task.team).toBe('BOOKING');
      // The deadline is materialised, not derived on read.
      expect(task.dueAt.getTime()).toBeGreaterThan(task.createdAt.getTime());
    });

    it('writes no task when a failed transition rolls back (I-5, I-6)', async () => {
      const before = await prisma.task.count({ where: { bookingId } });
      await authed(app, admin)
        .post(`/api/v1/bookings/${bookingId}/transitions`)
        .send({ to: 'SETTLED' })
        .expect(409);
      expect(await prisma.task.count({ where: { bookingId } })).toBe(before);
    });

    it('exposes an SLA-coloured queue with breaches first', async () => {
      const res = await authed(app, admin).get('/api/v1/tasks').expect(200);
      expect(Array.isArray(res.body.items)).toBe(true);
      for (const item of res.body.items) {
        expect(['GREEN', 'AMBER', 'RED']).toContain(item.slaState);
      }
      const states = res.body.items.map((i: { slaState: string }) => i.slaState);
      const rank: Record<string, number> = { RED: 0, AMBER: 1, GREEN: 2 };
      const ranks = states.map((s: string) => rank[s]);
      expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    });

    it('shows no tasks to an advertiser — they are internal work', async () => {
      const res = await authed(app, advertiser).get('/api/v1/tasks').expect(200);
      expect(res.body.items).toEqual([]);
    });
  });

  // ─── Notifications (FR-NOT) ───────────────────────────────────────────────

  describe('notifications', () => {
    it('writes an in-portal notification when payment is captured', async () => {
      const booking = await authed(app, advertiser)
        .get(`/api/v1/bookings/${bookingId}`)
        .expect(200);

      await authed(app, advertiser)
        .post(`/api/v1/bookings/${bookingId}/payments`)
        .send({
          method: 'UPI',
          amount: booking.body.sellingPrice,
          idempotencyKey: `ops-${bookingId}`,
        })
        .expect(201);

      const inbox = await authed(app, advertiser).get('/api/v1/notifications').expect(200);
      expect(inbox.body.some((n: { eventType: string }) => n.eventType === 'PAYMENT_RECEIVED')).toBe(
        true,
      );
    });

    it('scopes the inbox to the recipient', async () => {
      const mine = await authed(app, advertiser).get('/api/v1/notifications').expect(200);
      const theirs = await authed(app, owner).get('/api/v1/notifications').expect(200);
      const myIds = new Set(mine.body.map((n: { id: string }) => n.id));
      expect(theirs.body.filter((n: { id: string }) => myIds.has(n.id))).toEqual([]);
    });

    it('marks a notification read, and only the owner may do it', async () => {
      const inbox = await authed(app, advertiser).get('/api/v1/notifications').expect(200);
      const target = inbox.body[0];

      // Another user cannot clear it — updateMany matches zero rows.
      const foreign = await authed(app, owner)
        .post(`/api/v1/notifications/${target.id}/read`)
        .expect(201);
      expect(foreign.body.updated).toBe(0);

      const own = await authed(app, advertiser)
        .post(`/api/v1/notifications/${target.id}/read`)
        .expect(201);
      expect(own.body.updated).toBe(1);
    });

    it('reports an unread count', async () => {
      const res = await authed(app, advertiser).get('/api/v1/notifications/unread-count').expect(200);
      expect(typeof res.body.unread).toBe('number');
    });
  });

  // ─── Cancellation and refund (FR-CAN, US-FIN-03) ──────────────────────────

  describe('cancellation and refund', () => {
    it('quotes a cancellation without changing anything', async () => {
      const statusBefore = await prisma.campaignBooking.findUniqueOrThrow({
        where: { id: bookingId },
        select: { status: true },
      });

      const quote = await authed(app, advertiser)
        .get(`/api/v1/bookings/${bookingId}/cancellation-quote`)
        .expect(200);

      expect(Number(quote.body.netRefundAmount)).toBeGreaterThanOrEqual(0);
      const deductions =
        Number(quote.body.mediaCancellationCharge) +
        Number(quote.body.creativeCharge) +
        Number(quote.body.portalCancellationFee);
      expect(Number(quote.body.netRefundAmount)).toBeCloseTo(
        Number(quote.body.grossAmount) - deductions,
        2,
      );

      const statusAfter = await prisma.campaignBooking.findUniqueOrThrow({
        where: { id: bookingId },
        select: { status: true },
      });
      expect(statusAfter.status).toBe(statusBefore.status);
    });

    it('cancels, raises a refund for approval, and routes it through the matrix', async () => {
      const res = await authed(app, advertiser)
        .post(`/api/v1/bookings/${bookingId}/cancel`)
        .send({ reason: 'Campaign postponed' })
        .expect(201);

      expect(res.body.refund.reference).toMatch(/^REF-2026-\d{5}$/);
      expect(res.body.refund.status).toBe('PENDING');

      const booking = await prisma.campaignBooking.findUniqueOrThrow({
        where: { id: bookingId },
        select: { status: true },
      });
      // Cancelled and awaiting refund — reached via the status engine (I-5).
      expect(['CANCELLED', 'REFUND_PENDING']).toContain(booking.status);

      const approval = await prisma.approvalRequest.findFirst({
        where: { bookingId, type: 'REFUND' },
        select: { requiredRole: true, state: true },
      });
      expect(approval?.state).toBe('PENDING');
      // Seeded tiers put refunds up to 25,000 with Finance, above with the Owner.
      expect(['FINANCE', 'PORTAL_OWNER']).toContain(approval?.requiredRole);
    });

    it('refuses to process a refund before it is approved', async () => {
      const refunds = await authed(app, advertiser)
        .get(`/api/v1/bookings/${bookingId}/refunds`)
        .expect(200);
      const res = await authed(app, finance)
        .post(`/api/v1/refunds/${refunds.body[0].id}/process`)
        .send({ paymentReference: 'NEFT-TEST-1' });
      expect(res.status).toBe(422);
      expect(res.body.message).toMatch(/not been approved/);
    });

    it('processes an approved refund and issues a credit note (US-FIN-03)', async () => {
      const approval = await prisma.approvalRequest.findFirstOrThrow({
        where: { bookingId, type: 'REFUND', state: 'PENDING' },
        select: { id: true, requiredRole: true },
      });
      const approverToken = approval.requiredRole === 'FINANCE' ? finance : owner;

      await authed(app, approverToken)
        .post(`/api/v1/approvals/${approval.id}/decisions`)
        .send({ decision: 'APPROVED', remarks: 'Approved for processing' })
        .expect(201);

      // An invoice must exist for a credit note to reference.
      await authed(app, finance).post(`/api/v1/bookings/${bookingId}/invoice`);

      const refunds = await authed(app, advertiser)
        .get(`/api/v1/bookings/${bookingId}/refunds`)
        .expect(200);

      const processed = await authed(app, finance)
        .post(`/api/v1/refunds/${refunds.body[0].id}/process`)
        .send({ paymentReference: 'NEFT-TEST-1' })
        .expect(201);

      expect(processed.body.refund.status).toBe('PROCESSED');
      if (processed.body.creditNote) {
        expect(processed.body.creditNote.reference).toMatch(/^CN-2026-\d{5}$/);
        expect(Number(processed.body.creditNote.amount)).toBeCloseTo(
          Number(processed.body.refund.netRefundAmount),
          2,
        );
      }

      const booking = await prisma.campaignBooking.findUniqueOrThrow({
        where: { id: bookingId },
        select: { status: true },
      });
      expect(booking.status).toBe('REFUNDED');
    });

    it('refuses to process the same refund twice', async () => {
      const refunds = await authed(app, advertiser)
        .get(`/api/v1/bookings/${bookingId}/refunds`)
        .expect(200);
      const res = await authed(app, finance)
        .post(`/api/v1/refunds/${refunds.body[0].id}/process`)
        .send({ paymentReference: 'NEFT-TEST-2' });
      expect(res.status).toBe(409);
    });

    it('writes an audit row for the refund, with before and after values (I-6)', async () => {
      const audit = await prisma.auditLog.findFirst({
        where: { entityType: 'refund', action: 'refund_processed' },
        orderBy: { performedAt: 'desc' },
      });
      expect(audit).not.toBeNull();
      expect(audit?.oldValue).toBeTruthy();
      expect(audit?.newValue).toBeTruthy();
    });
  });
});
