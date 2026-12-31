import { hash, verify } from '@node-rs/argon2';
import {
  type AuthErrorCode,
  type OAuthErrorCode,
  isStorableText,
  localeSchema,
  NAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  timezoneSchema,
  userNameSchema,
} from '@takt/contracts';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { APIError, createAuthMiddleware, getOAuthState } from 'better-auth/api';
import { newId } from '../shared/domain/id.js';
import type { MailQueue } from '../mail/application/ports/mail-queue.js';
import {
  ConfirmEmailChangeMessage,
  MailLocales,
  ResetPasswordMessage,
  VerifyEmailMessage,
} from '../mail/domain/mail-message.js';
import { ARGON2_OPTIONS } from './argon2-options.js';
import type { IsDeletedUser } from './deleted-user.js';
import { LoginAttemptLimiter } from './login-attempts/login-attempt-limiter.js';

const SESSION_EXPIRES_IN_SECONDS = 30 * 24 * 60 * 60;
const SESSION_UPDATE_AGE_SECONDS = 24 * 60 * 60;
const RATE_LIMIT_WINDOW_SECONDS = 60;
const VERIFY_EMAIL_RATE_LIMIT_WINDOW_SECONDS = 10;
const VERIFY_EMAIL_RATE_LIMIT_MIN_MAX = 100;

export interface AuthDeps {
  /** Prisma Client (or any object with the same delegates). */
  prisma: Parameters<typeof prismaAdapter>[0];
  nodeEnv: 'development' | 'test' | 'production';
  secret: string;
  baseURL: string;
  rateLimitMax: number;
  /** Failed sign-in counter. One instance per app, so test apps do not share counters. */
  loginAttempts: LoginAttemptLimiter;
  /** Counter of verification and password reset requests. Separate from `loginAttempts`. */
  recoveryAttempts: LoginAttemptLimiter;
  mailQueue: MailQueue;
  isDeletedUser: IsDeletedUser;
  /** GitHub OAuth keys. `null` turns GitHub sign-in off. */
  github: { clientId: string; clientSecret: string } | null;
}

const EMAIL_VERIFICATION_EXPIRES_IN_SECONDS = 24 * 60 * 60;
const RESET_PASSWORD_EXPIRES_IN_SECONDS = 60 * 60;
// Only the hash of a password is stored, so any character is allowed there.
const PASSWORD_FIELDS = new Set(['password', 'newPassword', 'currentPassword']);
const RECOVERY_PATHS = ['/send-verification-email', '/request-password-reset'];

/**
 * Looks for a string that the database cannot store. Password fields are skipped. The walk uses a
 * stack and no recursion, so a deeply nested body cannot overflow the call stack.
 */
function hasUnstorableText(body: unknown): boolean {
  const stack: unknown[] = [body];
  while (stack.length > 0) {
    const value = stack.pop();
    if (typeof value === 'string') {
      if (!isStorableText(value)) return true;
    } else if (typeof value === 'object' && value !== null) {
      for (const [key, child] of Object.entries(value)) {
        if (!PASSWORD_FIELDS.has(key)) stack.push(child);
      }
    }
  }
  return false;
}

/** Builds the limiter key from the socket IP (set by `clientIpMiddleware`) and the email. */
function loginAttemptKey(ctx: { headers?: Headers; body?: unknown }): string | undefined {
  const email = (ctx.body as { email?: unknown } | undefined)?.email;
  if (typeof email !== 'string') return undefined;
  const ip = ctx.headers?.get('x-forwarded-for') ?? 'unknown';
  return `${ip}|${email.trim().toLowerCase()}`;
}

/** The mail language of a user. `locale` is an additional field, so the type of `user` does not show it. */
function mailLocale(user: object): MailLocales {
  return (user as { locale?: unknown }).locale === 'en' ? MailLocales.En : MailLocales.Ru;
}

function tooManyAttempts(message: string, retryAfterSeconds: number) {
  return new APIError(
    'TOO_MANY_REQUESTS',
    { code: 'TOO_MANY_ATTEMPTS' satisfies AuthErrorCode, message },
    { 'Retry-After': String(retryAfterSeconds) },
  );
}

/** Creates the Better Auth instance. Services come in as `deps`, so hooks can use DI-managed objects. */
export function createAuth(deps: AuthDeps) {
  const isProduction = deps.nodeEnv === 'production';
  const rateLimitRule = { window: RATE_LIMIT_WINDOW_SECONDS, max: deps.rateLimitMax };

  // Better Auth gives this path its global default of 100 requests per 10 seconds. The full e2e suite
  // goes over it, so a higher configured limit must apply here too. The limit never drops below 100.
  const verifyEmailRateLimitRule = {
    window: VERIFY_EMAIL_RATE_LIMIT_WINDOW_SECONDS,
    max: Math.max(VERIFY_EMAIL_RATE_LIMIT_MIN_MAX, deps.rateLimitMax),
  };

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
      resetPasswordTokenExpiresIn: RESET_PASSWORD_EXPIRES_IN_SECONDS,
      // The link is built here, because the app route is `/reset/:token` and not the Better Auth callback.
      // Awaited on purpose: a failed insert into the queue must fail the request.
      // A deleted user gets no mail, and the answer stays the same as for an unknown email.
      sendResetPassword: async ({ user, token }) => {
        if (await deps.isDeletedUser({ userId: user.id })) return;
        await deps.mailQueue.enqueue(
          new ResetPasswordMessage(user.email, `${deps.baseURL}/reset/${token}`, mailLocale(user)),
        );
      },
      password: {
        hash: (password) => hash(password, ARGON2_OPTIONS),
        verify: ({ password, hash: stored }) => verify(stored, password),
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      expiresIn: EMAIL_VERIFICATION_EXPIRES_IN_SECONDS,
      autoSignInAfterVerification: false,
      // Awaited on purpose: a failed insert into the queue must fail the request.
      sendVerificationEmail: async ({ user, url }) => {
        if (await deps.isDeletedUser({ userId: user.id })) return;
        await deps.mailQueue.enqueue(new VerifyEmailMessage(user.email, url, mailLocale(user)));
      },
    },
    socialProviders: deps.github
      ? {
          github: {
            clientId: deps.github.clientId,
            clientSecret: deps.github.clientSecret,
            // Sign-in from the login page must not create a user. Sign-up passes `requestSignUp: true`.
            disableImplicitSignUp: true,
            mapProfileToUser: async (profile) => {
              // The state comes from the client, so the value is checked like a sign-up field.
              const state = (await getOAuthState()) as {
                timezone?: unknown;
                locale?: unknown;
              } | null;
              const timezone = timezoneSchema.safeParse(state?.timezone);
              const locale = localeSchema.safeParse(state?.locale);
              return {
                name: (profile.name?.trim() || profile.login).slice(0, NAME_MAX_LENGTH),
                timezone: timezone.success ? timezone.data : 'UTC',
                locale: locale.success ? locale.data : 'ru',
              };
            },
          },
        }
      : {},
    account: {
      encryptOAuthTokens: true,
      accountLinking: {
        enabled: true,
        // A user with an unverified email could be someone else's address, so linking is refused.
        // Better Auth does not document this option and the default is `true`, so it is set on purpose.
        requireLocalEmailVerified: true,
        // Explicit linking from a session may use a GitHub email that differs from the Takt one.
        // Implicit linking at sign-in still needs the same verified email on both sides.
        allowDifferentEmails: true,
      },
    },
    verification: { storeIdentifier: 'hashed' },
    session: {
      expiresIn: SESSION_EXPIRES_IN_SECONDS,
      updateAge: SESSION_UPDATE_AGE_SECONDS,
    },
    user: {
      changeEmail: {
        enabled: true,
        // Verified emails need a confirmation from the old address first. Awaited on purpose.
        sendChangeEmailConfirmation: async ({ user, newEmail, url }) => {
          await deps.mailQueue.enqueue(
            new ConfirmEmailChangeMessage(user.email, newEmail, url, mailLocale(user)),
          );
        },
      },
      // `emailVerified` of an OAuth user comes from the provider. Without it a user would be created
      // first and only then rejected.
      validateUserInfo: ({ user, source }) => {
        if (source.method === 'oauth' && source.action === 'create-user' && !user.emailVerified) {
          return { error: 'email_not_verified' satisfies OAuthErrorCode };
        }
      },
      fields: { image: 'avatarUrl' },
      additionalFields: {
        timezone: {
          type: 'string',
          required: true,
          input: true,
          validator: { input: timezoneSchema },
        },
        locale: {
          type: 'string',
          required: true,
          input: true,
          defaultValue: 'ru',
          validator: { input: localeSchema },
        },
        theme: { type: 'string', required: true, input: false, defaultValue: 'system' },
        deletedAt: { type: 'date', required: false, input: false, returned: false },
      },
    },
    databaseHooks: {
      session: {
        create: {
          // Second line of defence for GitHub and any future sign-in method: no session for a deleted user.
          before: async (session) => {
            if (await deps.isDeletedUser({ userId: session.userId })) return false;
          },
        },
      },
      user: {
        update: {
          // Following the link sent to a new address proves that address. Better Auth keeps the old
          // `emailVerified` flag in the unverified flow, so it is set here. Only the `/verify-email`
          // endpoint may do it: an OAuth sign-in can also update the email, and that email stays unverified.
          before: async (data, context) => {
            if (context?.path !== '/verify-email' || typeof data.email !== 'string') return;
            return { data: { ...data, emailVerified: true } };
          },
        },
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
        '/sign-in/social': rateLimitRule,
        '/link-social': rateLimitRule,
        '/send-verification-email': rateLimitRule,
        '/request-password-reset': rateLimitRule,
        // Replaces the built-in limit of 3 requests per 10 seconds for sensitive paths.
        '/change-email': rateLimitRule,
        '/verify-email': verifyEmailRateLimitRule,
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Must stay first: the code below already reads the database with values of the body.
        if (hasUnstorableText(ctx.body)) {
          throw new APIError('BAD_REQUEST', {
            code: 'VALIDATION_ERROR',
            message: 'The text must not contain NUL or a lone surrogate',
          });
        }
        if (ctx.path === '/sign-in/email') {
          const key = loginAttemptKey(ctx);
          if (key === undefined) return;
          const { allowed, retryAfterSeconds } = deps.loginAttempts.check(key);
          if (!allowed) {
            throw tooManyAttempts('Too many failed sign-in attempts', retryAfterSeconds);
          }
          const email = (ctx.body as { email: string }).email;
          if (await deps.isDeletedUser({ email })) {
            // Same answer and same counting as a wrong password, so the deletion is not revealed.
            deps.loginAttempts.recordFailure(key);
            throw new APIError('UNAUTHORIZED', {
              code: 'INVALID_EMAIL_OR_PASSWORD' satisfies AuthErrorCode,
              message: 'Invalid email or password',
            });
          }
          return;
        }
        if (RECOVERY_PATHS.includes(ctx.path)) {
          const key = loginAttemptKey(ctx);
          if (key === undefined) return;
          const { allowed, retryAfterSeconds } = deps.recoveryAttempts.check(key);
          if (!allowed) throw tooManyAttempts('Too many requests', retryAfterSeconds);
          // These requests are not split into failed and successful ones, so each one counts.
          deps.recoveryAttempts.recordFailure(key);
          return;
        }
        if (ctx.path === '/change-password') {
          // Ends the other sessions whatever the client sent.
          const body = (ctx.body ?? {}) as Record<string, unknown>;
          return { context: { ...ctx, body: { ...body, revokeOtherSessions: true } } };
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
