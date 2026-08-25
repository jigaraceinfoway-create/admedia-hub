import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { PrismaService } from '../../prisma/prisma.service';
import { AppConfig } from '../../config/app-config';
import type { Principal } from '../../common/principal';
import {
  NOTIFICATION_EVENTS,
  NOTIFICATION_JOB,
  NOTIFICATION_QUEUE,
  renderSubject,
  type NotificationEvent,
} from './notification-events';

@Injectable()
export class NotificationsService implements OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly connection: IORedis;
  private readonly queue: Queue;

  constructor(
    private readonly prisma: PrismaService,
    config: AppConfig,
  ) {
    this.connection = new IORedis(config.env.REDIS_URL, { maxRetriesPerRequest: null });
    this.queue = new Queue(NOTIFICATION_QUEUE, { connection: this.connection });
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue.close();
    await this.connection.quit();
  }

  /**
   * Record and dispatch a notification (FR-NOT-01).
   *
   * The in-portal row is written synchronously so the recipient sees it
   * immediately; the external channels are queued, because an SMTP or WhatsApp
   * timeout must never fail the business transaction that triggered it.
   */
  async notify(
    userId: string,
    event: NotificationEvent,
    vars: Record<string, string>,
    bookingId?: string,
  ): Promise<void> {
    const template = NOTIFICATION_EVENTS[event];
    const subject = renderSubject(event, vars);
    const body = template.body(vars);

    await this.prisma.notification.createMany({
      data: template.channels.map((channel) => ({
        userId,
        channel,
        eventType: event,
        subject,
        body,
        bookingId,
        // In-portal is delivered the moment it is written; the rest are marked
        // sent by the worker once the provider accepts them.
        sentAt: channel === 'IN_PORTAL' ? new Date() : null,
      })),
    });

    const external = template.channels.filter((c) => c !== 'IN_PORTAL');
    if (external.length === 0) return;

    try {
      await this.queue.add(
        NOTIFICATION_JOB,
        { userId, event, vars, bookingId },
        // Retry with backoff: a transient SMTP failure should not lose the
        // notification, but it must not retry forever either.
        { attempts: 5, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: 100 },
      );
    } catch (error) {
      // Redis being down degrades delivery, not the booking flow.
      this.logger.error(
        `Could not enqueue ${event} for user ${userId}: ${
          error instanceof Error ? error.message : 'unknown'
        }`,
      );
    }
  }

  /** The caller's in-portal inbox. */
  async list(principal: Principal) {
    return this.prisma.notification.findMany({
      where: { userId: principal.userId, channel: 'IN_PORTAL' },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        eventType: true,
        subject: true,
        body: true,
        bookingId: true,
        readAt: true,
        createdAt: true,
      },
    });
  }

  /** Mark as read. Scoped by userId so one user cannot clear another's inbox. */
  async markRead(principal: Principal, notificationId: string): Promise<{ updated: number }> {
    const result = await this.prisma.notification.updateMany({
      where: { id: notificationId, userId: principal.userId },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }

  async unreadCount(principal: Principal): Promise<{ unread: number }> {
    const unread = await this.prisma.notification.count({
      where: { userId: principal.userId, channel: 'IN_PORTAL', readAt: null },
    });
    return { unread };
  }
}
