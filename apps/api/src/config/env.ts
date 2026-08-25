import { z } from 'zod';

/**
 * Configuration schema, validated at boot.
 *
 * The process crashes loudly on missing or malformed config rather than running
 * degraded (AGENTS.md §3.6). A server that starts with a bad DATABASE_URL and
 * fails on first request is strictly worse than one that never starts.
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  PORT: z.coerce.number().int().positive().default(3001),

  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(12).default(12),

  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),

  /**
   * Gateway webhook signing secret. Optional so local development runs without
   * one, but the webhook endpoint REFUSES all traffic when it is unset — an
   * unauthenticated public endpoint that mutates payment state is worse than a
   * missing feature.
   */
  PAYMENT_WEBHOOK_SECRET: z.string().min(16).optional(),

  DEFAULT_CURRENCY: z.string().length(3).default('INR'),
  DEFAULT_TIMEZONE: z.string().default('Asia/Kolkata'),
  MAX_UPLOAD_MB: z.coerce.number().int().positive().default(25),
});

export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid configuration — refusing to start:\n${detail}`);
  }
  return parsed.data;
}

export function corsOrigins(env: Env): string[] {
  return env.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}
