import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { AppConfig } from './config/app-config';
import { corsOrigins } from './config/env';
import { DomainExceptionFilter } from './common/domain-exception.filter';
import { BODY_LIMIT } from './config/upload-limits';
import { startNotificationWorker } from './worker-runtime';

async function bootstrap(): Promise<void> {
  // rawBody: true retains the exact received bytes. Gateway webhook signatures
  // are computed over those bytes, so re-serialising the parsed DTO — whose key
  // order and formatting can differ — would reject legitimate callbacks.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    rawBody: true,
  });
  const config = app.get(AppConfig);
  const { env } = config;

  // Express defaults the JSON body limit to 100kb, which rejects every real
  // upload. BODY_LIMIT derives from MAX_UPLOAD_MB (config/upload-limits.ts) so
  // there is one number to change. useBodyParser rather than app.use(json())
  // keeps Nest's rawBody capture intact, which the webhook signature depends on.
  app.useBodyParser('json', { limit: BODY_LIMIT });
  app.useBodyParser('urlencoded', { limit: BODY_LIMIT, extended: true });

  app.use(helmet());

  // Correlation id propagated end to end, so a log line can be traced to a
  // request without logging the body (which may contain PII or cost figures).
  app.use((req: Request, res: Response, next: NextFunction) => {
    const id = (req.headers['x-correlation-id'] as string) || randomUUID();
    req.headers['x-correlation-id'] = id;
    res.setHeader('x-correlation-id', id);
    next();
  });

  app.enableCors({
    origin: corsOrigins(env),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });

  // /health stays off the version prefix: Dockerfile.api's HEALTHCHECK and
  // compose's service_healthy gate both probe /health directly.
  app.setGlobalPrefix('api/v1', { exclude: ['health'] });

  app.useGlobalPipes(
    new ValidationPipe({
      // forbidNonWhitelisted is the mass-assignment guard: a request that tries
      // to smuggle partner_cost, portal_margin or status is rejected outright
      // rather than silently ignored (AGENTS.md §3.6, §5.4).
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );

  app.useGlobalFilters(new DomainExceptionFilter());

  // Required for graceful SIGTERM handling — node is PID 1 in the container.
  app.enableShutdownHooks();

  // Hosts whose free tier has no background-worker type can run the queue
  // consumer inside this process. Off by default: a worker sharing the event
  // loop with request handling is a compromise, and every deployment that can
  // afford a second process should run `node apps/api/dist/worker.js` instead.
  if (process.env.RUN_WORKER_IN_PROCESS === 'true') {
    const running = await startNotificationWorker(env);
    // Nest's own shutdown hooks close the HTTP server; this drains the queue
    // alongside them. Awaiting inside the handler keeps the event loop alive
    // until in-flight jobs finish, so a deploy does not drop them mid-flight
    // (AGENTS.md §6.3).
    const bootLogger = new Logger('Bootstrap');
    for (const signal of ['SIGTERM', 'SIGINT'] as const) {
      process.once(signal, () => {
        bootLogger.log(`${signal} received — finishing in-flight jobs before exit`);
        void running.close().then(() => bootLogger.log('Queue drained'));
      });
    }
    bootLogger.warn(
      'Queue worker is running IN-PROCESS with the API. Acceptable on a free tier, not in production.',
    );
  }

  await app.listen(env.PORT, '0.0.0.0');
  new Logger('Bootstrap').log(`API listening on :${env.PORT} (${env.NODE_ENV})`);
}

bootstrap().catch((error) => {
  // Config validation failures land here. Exit non-zero so the container
  // restarts rather than sitting in a half-started state.
  // eslint-disable-next-line no-console
  console.error('Failed to start API:', error);
  process.exit(1);
});
