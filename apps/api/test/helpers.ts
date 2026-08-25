import { INestApplication, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DomainExceptionFilter } from '../src/common/domain-exception.filter';

/**
 * Boots the real application against the real database (AGENTS.md §5.2 — never
 * mock what we own). Mirrors main.ts so the pipes and filters under test are
 * the ones that actually run in production.
 */
export async function createTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  // rawBody mirrors main.ts so the webhook signature path under test is the
  // one that actually runs in production.
  const app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true });

  // Mirrors main.ts. Without this the suite runs against Express's 100kb
  // default and would pass while real uploads fail in production.
  const bodyLimitMb = Math.ceil((Number(process.env.MAX_UPLOAD_MB ?? 25) * 4) / 3) + 2;
  app.useBodyParser('json', { limit: `${bodyLimitMb}mb` });
  app.setGlobalPrefix('api/v1', { exclude: ['health'] });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.useGlobalFilters(new DomainExceptionFilter());
  await app.init();
  return app;
}

export const SEED_PASSWORD = 'AdMedia!Dev1';

export const SEED_USERS = {
  portalAdmin: 'admin@admediahub.test',
  portalOwner: 'owner@admediahub.test',
  finance: 'finance@admediahub.test',
  advertiserAdmin: 'admin@sunriseretail.test',
  partnerBennett: 'ops@bennettmediagroup.test',
  partnerLok: 'ops@lokprakashanltd.test',
} as const;

export async function login(app: INestApplication, email: string): Promise<string> {
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .send({ email, password: SEED_PASSWORD })
    .expect(200);
  return res.body.accessToken as string;
}

export function authed(app: INestApplication, token: string) {
  const agent = request(app.getHttpServer());
  return {
    get: (url: string) => agent.get(url).set('Authorization', `Bearer ${token}`),
    post: (url: string) => agent.post(url).set('Authorization', `Bearer ${token}`),
    put: (url: string) => agent.put(url).set('Authorization', `Bearer ${token}`),
    delete: (url: string) => agent.delete(url).set('Authorization', `Bearer ${token}`),
  };
}
