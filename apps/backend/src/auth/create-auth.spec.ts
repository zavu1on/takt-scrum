import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AuthDeps, createAuth } from './create-auth.js';
import { LoginAttemptLimiter } from './login-attempts/login-attempt-limiter.js';

const BASE_URL = 'http://localhost:5000';

// A forged token is rejected before any database access, so the database and the ports stay empty.
const anAuth = ({ rateLimitMax }: { rateLimitMax: number }) =>
  createAuth({
    prisma: {} as AuthDeps['prisma'],
    nodeEnv: 'test',
    secret: 'unit-test-secret-with-at-least-32-characters',
    baseURL: BASE_URL,
    rateLimitMax,
    loginAttempts: new LoginAttemptLimiter(),
    recoveryAttempts: new LoginAttemptLimiter(),
    mailQueue: {} as AuthDeps['mailQueue'],
    isDeletedUser: async () => false,
    github: null,
  });

// The rate limit counters are shared by the whole process, so each test uses its own IP.
const verifyEmail = (auth: ReturnType<typeof createAuth>, ip: string) =>
  auth.handler(
    new Request(`${BASE_URL}/api/auth/verify-email?token=forged`, {
      headers: { 'x-forwarded-for': ip },
    }),
  );

/** Sends requests one after another and returns the status of each one. */
async function statusesOf(auth: ReturnType<typeof createAuth>, ip: string, count: number) {
  const statuses: number[] = [];
  for (let sent = 0; sent < count; sent++) statuses.push((await verifyEmail(auth, ip)).status);
  return statuses;
}

// 401 is the answer of the endpoint itself to a forged token.
const rejectedToken = (count: number) => Array<number>(count).fill(401);

describe('rate limit of /verify-email', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('follows a configured limit that is higher than 100 requests', async () => {
    const auth = anAuth({ rateLimitMax: 1000 });

    const statuses = await statusesOf(auth, '203.0.113.1', 101);

    expect(statuses).toEqual(rejectedToken(101));
  });

  it('blocks the 101st request when the configured limit is lower than 100', async () => {
    const auth = anAuth({ rateLimitMax: 20 });

    const statuses = await statusesOf(auth, '203.0.113.2', 101);

    expect(statuses).toEqual([...rejectedToken(100), 429]);
  });

  it('lets a blocked client in again after 10 seconds without requests', async () => {
    const auth = anAuth({ rateLimitMax: 20 });
    const ip = '203.0.113.3';
    await statusesOf(auth, ip, 100);
    const lastAllowedAt = Date.now();

    vi.setSystemTime(lastAllowedAt + 9_999);
    expect((await verifyEmail(auth, ip)).status).toBe(429);

    vi.setSystemTime(lastAllowedAt + 10_000);
    expect((await verifyEmail(auth, ip)).status).toBe(401);
  });
});
