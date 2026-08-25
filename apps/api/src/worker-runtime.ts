import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { Worker, type Job } from 'bullmq';
import IORedis from 'ioredis';
import { createTransport, type Transporter } from 'nodemailer';
import type { Env } from './config/env';
import {
  NOTIFICATION_EVENTS,
  NOTIFICATION_JOB,
  NOTIFICATION_QUEUE,
  renderSubject,
  type NotificationJobData,
} from './modules/notifications/notification-events';

/**
 * BullMQ consumer — notifications, PDF generation, settlement runs and
 * dashboard aggregation (AGENTS.md §6.2).
 *
 * The queue processing lives here rather than in the entrypoint so it can run
 * two ways from one implementation:
 *
 *   - as its own process (`node apps/api/dist/worker.js`), which is what
 *     compose and any real deployment do, so the worker scales and fails
 *     independently of the API;
 *   - inside the API process, for hosts whose free tier has no background
 *     worker. Same code, same queue, one less container.
 *
 * The second mode is a hosting concession, not a design preference: a worker
 * sharing a process with the API competes with request handling for the event
 * loop, and a crash takes both down.
 */
const logger = new Logger('Worker');

async function sendNotification(
  prisma: PrismaClient,
  mailer: Transporter,
  mailFrom: string,
  data: NotificationJobData,
): Promise<void> {
  const template = NOTIFICATION_EVENTS[data.event];
  if (!template) throw new Error(`Unknown notification event "${data.event}"`);

  const user = await prisma.user.findUnique({
    where: { id: data.userId },
    select: { email: true, fullName: true, isActive: true },
  });
  // A deleted or disabled recipient is not a failure worth retrying.
  if (!user || !user.isActive) {
    logger.warn(`Skipping ${data.event}: user ${data.userId} is absent or inactive`);
    return;
  }

  const subject = renderSubject(data.event, data.vars);
  const body = template.body(data.vars);

  for (const channel of template.channels) {
    if (channel === 'IN_PORTAL') continue; // written synchronously by the API

    if (channel === 'EMAIL') {
      await mailer.sendMail({ from: mailFrom, to: user.email, subject, text: body });
    } else {
      // SMS and WhatsApp providers are an SRS §9.2 open item. Log rather than
      // silently dropping, so the gap is visible instead of looking delivered.
      logger.warn(
        `${channel} provider not configured — ${data.event} for ${user.email} not delivered`,
      );
      continue;
    }

    await prisma.notification.updateMany({
      where: { userId: data.userId, eventType: data.event, channel, sentAt: null },
      data: { sentAt: new Date() },
    });
  }
}

export interface RunningWorker {
  readonly worker: Worker;
  /** Finish in-flight jobs, then release Redis and Prisma. */
  close(): Promise<void>;
}

/**
 * Start consuming the notification queue.
 *
 * Takes its own Prisma client rather than borrowing the API's: the worker
 * outlives individual requests and must not be affected by the API's
 * connection lifecycle.
 */
export async function startNotificationWorker(env: Env): Promise<RunningWorker> {
  const prisma = new PrismaClient();
  await prisma.$connect();

  const mailer = createTransport({
    host: process.env.SMTP_HOST ?? 'mail',
    port: Number(process.env.SMTP_PORT ?? 1025),
    // Mailpit accepts anything locally; a hosted relay on 465 needs TLS.
    secure: process.env.SMTP_SECURE === 'true',
    ...(process.env.SMTP_USER
      ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD ?? '' } }
      : {}),
  });
  const mailFrom = process.env.MAIL_FROM ?? 'AdMedia Hub <no-reply@admediahub.local>';

  // maxRetriesPerRequest must be null for BullMQ's blocking connection.
  const connection = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });

  const worker = new Worker(
    NOTIFICATION_QUEUE,
    async (job: Job) => {
      logger.log(`Processing ${job.name} (${job.id})`);
      switch (job.name) {
        case NOTIFICATION_JOB:
          await sendNotification(prisma, mailer, mailFrom, job.data as NotificationJobData);
          return { ok: true };
        case 'noop':
          return { ok: true };
        default:
          // Unknown job names fail loudly rather than silently succeeding —
          // a silently-dropped settlement run is a financial incident.
          throw new Error(`No handler registered for job "${job.name}"`);
      }
    },
    { connection, concurrency: Number(process.env.WORKER_CONCURRENCY ?? 5) },
  );

  worker.on('failed', (job, error) => {
    logger.error(`Job ${job?.name} (${job?.id}) failed: ${error.message}`);
  });

  logger.log(`Worker listening on queue "${NOTIFICATION_QUEUE}"`);

  return {
    worker,
    async close(): Promise<void> {
      await worker.close();
      await connection.quit();
      await prisma.$disconnect();
    },
  };
}
