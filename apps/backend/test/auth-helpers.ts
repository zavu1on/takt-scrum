import { randomUUID } from 'node:crypto';

export const ORIGIN = 'http://localhost:3000';
export const PASSWORD = 'correct-horse-1';
export const DAY_SECONDS = 24 * 60 * 60;

/** Each test gets its own email, because the database is shared by all test files. */
export function uniqueEmail(prefix = 'anna') {
  return `${prefix}.${randomUUID()}@example.com`;
}

export function signUpBody(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Анна',
    email: uniqueEmail(),
    password: PASSWORD,
    timezone: 'Europe/Moscow',
    ...overrides,
  };
}

/** Returns the `Set-Cookie` header of a supertest response as an array. */
export function setCookies(res: { headers: Record<string, unknown> }): string[] {
  const header = res.headers['set-cookie'];
  return Array.isArray(header) ? (header as string[]) : [];
}

export function sessionCookie(res: { headers: Record<string, unknown> }): string | undefined {
  return setCookies(res).find((cookie) => cookie.includes('session_token='));
}
