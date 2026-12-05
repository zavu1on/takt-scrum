import { hash, verify } from '@node-rs/argon2';
import {
  type AuthErrorCode,
  NAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  timezoneSchema,
  userNameSchema,
} from '@takt/contracts';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { newId } from '../shared/domain/id.js';
import { LoginAttemptLimiter } from './login-attempts/login-attempt-limiter.js';

const SESSION_EXPIRES_IN_SECONDS = 30 * 24 * 60 * 60;
const SESSION_UPDATE_AGE_SECONDS = 24 * 60 * 60;
const RATE_LIMIT_WINDOW_SECONDS = 60;

// Argon2id with the OWASP minimum parameters. `algorithm: 2` is Argon2id.
const ARGON2_OPTIONS = { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export interface AuthDeps {
  /** Prisma Client (or any object with the same delegates). */
  prisma: Parameters<typeof prismaAdapter>[0];
  nodeEnv: 'development' | 'test' | 'production';
  secret: string;
  baseURL: string;
  rateLimitMax: number;
  /** Failed sign-in counter. One instance per app, so test apps do not share counters. */
  loginAttempts: LoginAttemptLimiter;
}

/** Builds the limiter key from the socket IP (set by `clientIpMiddleware`) and the email. */
function loginAttemptKey(ctx: { headers?: Headers; body?: unknown }): string | undefined {
  const email = (ctx.body as { email?: unknown } | undefined)?.email;
  if (typeof email !== 'string') return undefined;
  const ip = ctx.headers?.get('x-forwarded-for') ?? 'unknown';
  return `${ip}|${email.trim().toLowerCase()}`;
}

/** Creates the Better Auth instance. Services come in as `deps`, so hooks can use DI-managed objects. */
export function createAuth(deps: AuthDeps) {
  const isProduction = deps.nodeEnv === 'production';
  const rateLimitRule = { window: RATE_LIMIT_WINDOW_SECONDS, max: deps.rateLimitMax };

  return betterAuth({
    secret: deps.secret,
    baseURL: deps.baseURL,
    database: prismaAdapter(deps.prisma, { provider: 'postgresql' }),
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      requireEmailVerification: false,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      revokeSessionsOnPasswordReset: true,
      password: {
        hash: (password) => hash(password, ARGON2_OPTIONS),
        verify: ({ password, hash: stored }) => verify(stored, password),
      },
    },
    verification: { storeIdentifier: 'hashed' },
    session: {
      expiresIn: SESSION_EXPIRES_IN_SECONDS,
      updateAge: SESSION_UPDATE_AGE_SECONDS,
    },
    user: {
      fields: { image: 'avatarUrl' },
      additionalFields: {
        timezone: {
          type: 'string',
          required: true,
          input: true,
          validator: { input: timezoneSchema },
        },
        locale: { type: 'string', required: true, input: false, defaultValue: 'ru' },
        theme: { type: 'string', required: true, input: false, defaultValue: 'system' },
        deletedAt: { type: 'date', required: false, input: false, returned: false },
      },
    },
    advanced: {
      database: { generateId: () => newId() },
      // The cookie name has no `__Secure-` prefix in any environment, so only the flag depends on NODE_ENV.
      useSecureCookies: false,
      defaultCookieAttributes: { secure: isProduction },
      // The test env skips the origin check by default, but tests must run the real configuration.
      disableOriginCheck: false,
      ipAddress: { ipAddressHeaders: ['x-forwarded-for'] },
    },
    rateLimit: {
      enabled: true,
      customRules: {
        '/sign-in/email': rateLimitRule,
        '/sign-up/email': rateLimitRule,
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === '/sign-in/email') {
          const key = loginAttemptKey(ctx);
          if (key === undefined) return;
          const { allowed, retryAfterSeconds } = deps.loginAttempts.check(key);
          if (!allowed) {
            throw new APIError(
              'TOO_MANY_REQUESTS',
              {
                code: 'TOO_MANY_ATTEMPTS' satisfies AuthErrorCode,
                message: 'Too many failed sign-in attempts',
              },
              { 'Retry-After': String(retryAfterSeconds) },
            );
          }
          return;
        }
        if (ctx.path !== '/sign-up/email') return;
        const body = ctx.body as { name?: unknown };
        const name = userNameSchema.safeParse(body.name);
        if (!name.success) {
          throw new APIError('BAD_REQUEST', {
            code: 'INVALID_NAME' satisfies AuthErrorCode,
            message: `Name must be 1 to ${NAME_MAX_LENGTH} characters`,
          });
        }
        return { context: { ...ctx, body: { ...body, name: name.data } } };
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== '/sign-in/email') return;
        const key = loginAttemptKey(ctx);
        if (key === undefined) return;
        const returned = ctx.context.returned;
        if (returned instanceof APIError) {
          // Format errors and other failures are not counted.
          const code = (returned.body as { code?: unknown } | undefined)?.code;
          if (code === 'INVALID_EMAIL_OR_PASSWORD') deps.loginAttempts.recordFailure(key);
        } else {
          deps.loginAttempts.reset(key);
        }
      }),
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
