const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

export interface LoginAttemptCheck {
  allowed: boolean;
  /** Seconds until the oldest failure leaves the window. It is 0 when the attempt is allowed. */
  retryAfterSeconds: number;
}

/**
 * Counts attempts per key in a sliding window, in process memory. It does not care what an
 * attempt is: failed sign-ins and every verification or reset request use their own instance.
 * A key is `${ip}|${email.toLowerCase()}`. The counters reset when the process restarts.
 */
export class LoginAttemptLimiter {
  private readonly failures = new Map<string, number[]>();

  /** @param now Returns the current time in milliseconds. */
  constructor(private readonly now: () => number = Date.now) {}

  /** Number of keys that still hold failures. */
  get size() {
    this.prune();
    return this.failures.size;
  }

  check(key: string): LoginAttemptCheck {
    this.prune();
    const times = this.failures.get(key);
    if (times === undefined || times.length < MAX_FAILURES) {
      return { allowed: true, retryAfterSeconds: 0 };
    }
    const retryAfterMs = times[0]! + WINDOW_MS - this.now();
    return { allowed: false, retryAfterSeconds: Math.ceil(retryAfterMs / 1000) };
  }

  recordFailure(key: string) {
    this.prune();
    const times = this.failures.get(key) ?? [];
    times.push(this.now());
    this.failures.set(key, times);
  }

  reset(key: string) {
    this.failures.delete(key);
  }

  // Runs on every call, so stale keys never pile up.
  private prune() {
    const threshold = this.now() - WINDOW_MS;
    for (const [key, times] of this.failures) {
      const fresh = times.filter((time) => time > threshold);
      if (fresh.length === 0) this.failures.delete(key);
      else if (fresh.length !== times.length) this.failures.set(key, fresh);
    }
  }
}
