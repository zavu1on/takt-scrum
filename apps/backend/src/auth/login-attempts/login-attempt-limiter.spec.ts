import { describe, expect, it } from 'vitest';
import { LoginAttemptLimiter } from './login-attempt-limiter.js';

const MINUTE = 60_000;
const KEY = '127.0.0.1|anna@example.com';

function aLimiter() {
  const clock = { time: 1_000_000 };
  const limiter = new LoginAttemptLimiter(() => clock.time);
  const fail = (key = KEY, times = 1) => {
    for (let i = 0; i < times; i++) limiter.recordFailure(key);
  };
  return { limiter, clock, fail };
}

describe('LoginAttemptLimiter', () => {
  it('allows an attempt after 4 failures and blocks it after 5 failures', () => {
    const { limiter, fail } = aLimiter();

    fail(KEY, 4);
    expect(limiter.check(KEY).allowed).toBe(true);

    fail();
    expect(limiter.check(KEY).allowed).toBe(false);
  });

  it('tells the client to retry when the oldest failure leaves the window', () => {
    const { limiter, clock, fail } = aLimiter();
    fail();
    clock.time += 4 * MINUTE;
    fail(KEY, 4);

    clock.time += 2 * MINUTE;

    // The oldest failure is 6 minutes old, so it leaves the 15 minute window in 9 minutes.
    expect(limiter.check(KEY)).toEqual({ allowed: false, retryAfterSeconds: 9 * 60 });
  });

  it('allows an attempt again once 15 minutes have passed since the failures', () => {
    const { limiter, clock, fail } = aLimiter();
    fail(KEY, 5);

    clock.time += 15 * MINUTE;

    expect(limiter.check(KEY).allowed).toBe(true);
  });

  it('keeps a failure inside the window until the last millisecond', () => {
    const { limiter, clock, fail } = aLimiter();
    fail(KEY, 5);

    clock.time += 15 * MINUTE - 1;

    expect(limiter.check(KEY)).toEqual({ allowed: false, retryAfterSeconds: 1 });
  });

  it('forgets earlier failures after a successful sign-in', () => {
    const { limiter, fail } = aLimiter();
    fail(KEY, 4);

    limiter.reset(KEY);
    fail(KEY, 4);

    expect(limiter.check(KEY).allowed).toBe(true);
  });

  it('counts failures of each key on its own', () => {
    const { limiter, fail } = aLimiter();
    fail(KEY, 5);

    expect(limiter.check('127.0.0.1|boris@example.com').allowed).toBe(true);
    expect(limiter.check('10.0.0.2|anna@example.com').allowed).toBe(true);
  });

  it('drops keys whose failures have all left the window', () => {
    const { limiter, clock, fail } = aLimiter();
    fail(KEY, 5);
    fail('127.0.0.1|old@example.com');

    clock.time += 16 * MINUTE;
    limiter.check(KEY);

    expect(limiter.size).toBe(0);
  });
});
