import type { ParseKeys } from 'i18next';

const AUTH_ERROR_KEYS = {
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'errors:auth.USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL',
  INVALID_EMAIL_OR_PASSWORD: 'errors:auth.INVALID_EMAIL_OR_PASSWORD',
  INVALID_TOKEN: 'errors:auth.INVALID_TOKEN',
  INVALID_PASSWORD: 'errors:auth.INVALID_PASSWORD',
  EMAIL_ALREADY_VERIFIED: 'errors:auth.EMAIL_ALREADY_VERIFIED',
  CREDENTIAL_ACCOUNT_NOT_FOUND: 'errors:auth.CREDENTIAL_ACCOUNT_NOT_FOUND',
} as const satisfies Record<string, ParseKeys<['errors']>>;

export const TOO_MANY_ATTEMPTS_KEY = 'errors:auth.TOO_MANY_ATTEMPTS' as const satisfies ParseKeys<
  ['errors']
>;
export const TOO_MANY_ATTEMPTS_LATER_KEY =
  'errors:auth.TOO_MANY_ATTEMPTS_LATER' as const satisfies ParseKeys<['errors']>;
const FALLBACK_KEY = 'errors:auth.FALLBACK' as const satisfies ParseKeys<['errors']>;

type AuthErrorKey =
  | (typeof AUTH_ERROR_KEYS)[keyof typeof AUTH_ERROR_KEYS]
  | typeof TOO_MANY_ATTEMPTS_LATER_KEY
  | typeof FALLBACK_KEY;

/**
 * Turns a Better Auth error code into an i18n key. `TOO_MANY_ATTEMPTS` needs the number of
 * minutes, so `useAuthErrorText` translates it with a `count`.
 */
export function authErrorText(code: string | undefined): AuthErrorKey {
  if (code === 'TOO_MANY_ATTEMPTS') return TOO_MANY_ATTEMPTS_LATER_KEY;
  if (code && code in AUTH_ERROR_KEYS) return AUTH_ERROR_KEYS[code as keyof typeof AUTH_ERROR_KEYS];
  return FALLBACK_KEY;
}
