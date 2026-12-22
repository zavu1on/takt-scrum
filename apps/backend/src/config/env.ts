import { z } from 'zod';

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    DATABASE_URL: z.url(),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    THROTTLE_TTL_MS: z.coerce.number().int().positive().default(60_000),
    THROTTLE_LIMIT: z.coerce.number().int().positive().default(100),
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: z.url().default('http://localhost:3000'),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
    SMTP_HOST: z.string().min(1).default('localhost'),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
    // z.coerce.boolean() would turn the string "false" into true.
    SMTP_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASS: z.string().min(1).optional(),
    MAIL_FROM: z.string().min(1).default('Takt <no-reply@takt.local>'),
    S3_ENDPOINT: z.url().default('http://localhost:9000'),
    S3_REGION: z.string().min(1).default('us-east-1'),
    S3_ACCESS_KEY_ID: z.string().min(1).default('takt'),
    S3_SECRET_ACCESS_KEY: z.string().min(1).default('takt-secret'),
    S3_BUCKET: z.string().min(1).default('takt-files'),
    GITHUB_CLIENT_ID: z.string().min(1).optional(),
    GITHUB_CLIENT_SECRET: z.string().min(1).optional(),
    // Lets a request set the server time. Only for e2e tests.
    E2E_CLOCK: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
  })
  .refine((env) => !(env.E2E_CLOCK && env.NODE_ENV === 'production'), {
    message: 'E2E_CLOCK must not be true when NODE_ENV is production',
    path: ['E2E_CLOCK'],
  })
  .refine((env) => (env.SMTP_USER === undefined) === (env.SMTP_PASS === undefined), {
    message: 'SMTP_USER and SMTP_PASS must be set together or not at all',
    path: ['SMTP_PASS'],
  })
  .refine(
    (env) => (env.GITHUB_CLIENT_ID === undefined) === (env.GITHUB_CLIENT_SECRET === undefined),
    {
      message: 'GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET must be set together or not at all',
      path: ['GITHUB_CLIENT_SECRET'],
    },
  );

export type Env = z.infer<typeof envSchema>;
