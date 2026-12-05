import { describe, expect, it } from 'vitest';
import { envSchema } from './env.js';

const validEnv = {
  DATABASE_URL: 'postgresql://takt:takt@localhost:5440/takt',
  BETTER_AUTH_SECRET: 'x'.repeat(32),
};

describe('envSchema', () => {
  it('rejects a config without DATABASE_URL', () => {
    expect(envSchema.safeParse({ BETTER_AUTH_SECRET: validEnv.BETTER_AUTH_SECRET }).success).toBe(
      false,
    );
  });

  it('rejects a config without BETTER_AUTH_SECRET', () => {
    expect(envSchema.safeParse({ DATABASE_URL: validEnv.DATABASE_URL }).success).toBe(false);
  });

  it('rejects a BETTER_AUTH_SECRET shorter than 32 characters', () => {
    expect(envSchema.safeParse({ ...validEnv, BETTER_AUTH_SECRET: 'x'.repeat(31) }).success).toBe(
      false,
    );
  });

  it('rejects a BETTER_AUTH_URL that is not a URL', () => {
    expect(envSchema.safeParse({ ...validEnv, BETTER_AUTH_URL: 'localhost' }).success).toBe(false);
  });

  it('rejects a non-integer AUTH_RATE_LIMIT_MAX', () => {
    expect(envSchema.safeParse({ ...validEnv, AUTH_RATE_LIMIT_MAX: '1.5' }).success).toBe(false);
  });

  it('fills in defaults', () => {
    const env = envSchema.parse(validEnv);

    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 5000,
      LOG_LEVEL: 'info',
      THROTTLE_TTL_MS: 60_000,
      THROTTLE_LIMIT: 100,
      BETTER_AUTH_URL: 'http://localhost:3000',
      AUTH_RATE_LIMIT_MAX: 20,
    });
  });
});
