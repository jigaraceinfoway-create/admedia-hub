import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { Worker, type Job } from 'bullmq';
import IORedis from 'ioredis';
import { createTransport, type Transporter } from 'nodemailer';
import { loadEnv } from './config/env';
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
 * Runs from the same image as the API with a different entrypoint. Compose
 * invokes it as `node apps/api/dist/worker.js`.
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

async function main(): Promise<void> {
  const env = loadEnv();
  const prisma = new PrismaClient();
  await prisma.$connect();

  const mailer = createTransport({
    host: process.env.SMTP_HOST ?? 'mail',
    port: Number(process.env.SMTP_PORT ?? 1025),
    // Mailpit accepts anything locally; real providers set credentials.
    secure: false,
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
    { connection, concurrency: 5 },
  );

  worker.on('failed', (job, error) => {
    logger.error(`Job ${job?.name} (${job?.id}) failed: ${error.message}`);
  });

  logger.log(`Worker listening on queue "${NOTIFICATION_QUEUE}"`);

  // Drain in-flight jobs on SIGTERM instead of dropping them (AGENTS.md §6.3).
  const shutdown = async (signal: string): Promise<void> => {
    logger.log(`${signal} received — finishing in-flight jobs before exit`);
    await worker.close();
    await connection.quit();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('Worker failed to start:', error);
  process.exit(1);
});
