import { describe, expect, it } from 'vitest';
import { corsOrigins, loadEnv } from './env';

const valid = {
  DATABASE_URL: 'postgresql://app:pw@db:5432/app_dev?schema=public',
  REDIS_URL: 'redis://cache:6379',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
};

describe('configuration loading', () => {
  it('applies documented defaults when optional values are absent', () => {
    const env = loadEnv(valid);
    expect(env.PORT).toBe(3001);
    expect(env.DEFAULT_CURRENCY).toBe('INR');
    expect(env.BCRYPT_ROUNDS).toBe(12);
  });

  it('refuses to start when a required value is missing', () => {
    const { DATABASE_URL: _omitted, ...rest } = valid;
    expect(() => loadEnv(rest)).toThrow(/DATABASE_URL/);
  });

  it('refuses a JWT secret below the minimum length', () => {
    expect(() => loadEnv({ ...valid, JWT_ACCESS_SECRET: 'short' })).toThrow(
      /at least 32 characters/,
    );
  });

  it('refuses a bcrypt cost below 12 (FR-SEC-01)', () => {
    expect(() => loadEnv({ ...valid, BCRYPT_ROUNDS: '8' })).toThrow(/BCRYPT_ROUNDS/);
  });

  it('parses a comma-separated CORS allowlist', () => {
    const env = loadEnv({ ...valid, CORS_ORIGINS: 'http://a.test, http://b.test ' });
    expect(corsOrigins(env)).toEqual(['http://a.test', 'http://b.test']);
  });
});
