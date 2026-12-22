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
      SMTP_HOST: 'localhost',
      SMTP_PORT: 1025,
      SMTP_SECURE: false,
      MAIL_FROM: 'Takt <no-reply@takt.local>',
    });
    expect(env.SMTP_USER).toBeUndefined();
    expect(env.SMTP_PASS).toBeUndefined();
  });

  it('defaults the S3 settings to the local RustFS', () => {
    expect(envSchema.parse(validEnv)).toMatchObject({
      S3_ENDPOINT: 'http://localhost:9000',
      S3_REGION: 'us-east-1',
      S3_ACCESS_KEY_ID: 'takt',
      S3_SECRET_ACCESS_KEY: 'takt-secret',
      S3_BUCKET: 'takt-files',
    });
  });

  it('rejects an S3_ENDPOINT that is not a URL', () => {
    expect(envSchema.safeParse({ ...validEnv, S3_ENDPOINT: 'rustfs' }).success).toBe(false);
  });

  it('accepts SMTP_USER and SMTP_PASS together', () => {
    expect(envSchema.safeParse({ ...validEnv, SMTP_USER: 'u', SMTP_PASS: 'p' }).success).toBe(true);
  });

  it('rejects SMTP_USER without SMTP_PASS', () => {
    expect(envSchema.safeParse({ ...validEnv, SMTP_USER: 'u' }).success).toBe(false);
  });

  it('rejects SMTP_PASS without SMTP_USER', () => {
    expect(envSchema.safeParse({ ...validEnv, SMTP_PASS: 'p' }).success).toBe(false);
  });

  it('accepts GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET together', () => {
    expect(
      envSchema.safeParse({ ...validEnv, GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 'secret' })
        .success,
    ).toBe(true);
  });

  it('accepts a config without GitHub keys', () => {
    const env = envSchema.parse(validEnv);

    expect(env.GITHUB_CLIENT_ID).toBeUndefined();
    expect(env.GITHUB_CLIENT_SECRET).toBeUndefined();
  });

  it('rejects GITHUB_CLIENT_ID without GITHUB_CLIENT_SECRET', () => {
    expect(envSchema.safeParse({ ...validEnv, GITHUB_CLIENT_ID: 'id' }).success).toBe(false);
  });

  it('rejects GITHUB_CLIENT_SECRET without GITHUB_CLIENT_ID', () => {
    expect(envSchema.safeParse({ ...validEnv, GITHUB_CLIENT_SECRET: 'secret' }).success).toBe(
      false,
    );
  });

  it('parses SMTP_SECURE as a boolean', () => {
    expect(envSchema.parse({ ...validEnv, SMTP_SECURE: 'true' }).SMTP_SECURE).toBe(true);
    expect(envSchema.parse({ ...validEnv, SMTP_SECURE: 'false' }).SMTP_SECURE).toBe(false);
  });

  it('rejects an SMTP_PORT outside the port range', () => {
    expect(envSchema.safeParse({ ...validEnv, SMTP_PORT: '70000' }).success).toBe(false);
  });

  it('keeps the e2e clock off by default', () => {
    expect(envSchema.parse(validEnv).E2E_CLOCK).toBe(false);
  });

  it('parses E2E_CLOCK as a boolean', () => {
    expect(envSchema.parse({ ...validEnv, E2E_CLOCK: 'true' }).E2E_CLOCK).toBe(true);
    expect(envSchema.parse({ ...validEnv, E2E_CLOCK: 'false' }).E2E_CLOCK).toBe(false);
  });

  it('rejects an E2E_CLOCK that is not true or false', () => {
    expect(envSchema.safeParse({ ...validEnv, E2E_CLOCK: '1' }).success).toBe(false);
  });

  it('accepts E2E_CLOCK=true in development', () => {
    expect(
      envSchema.parse({ ...validEnv, NODE_ENV: 'development', E2E_CLOCK: 'true' }).E2E_CLOCK,
    ).toBe(true);
  });

  it('rejects E2E_CLOCK=true in production on the path E2E_CLOCK', () => {
    const result = envSchema.safeParse({ ...validEnv, NODE_ENV: 'production', E2E_CLOCK: 'true' });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['E2E_CLOCK']]);
  });
});
