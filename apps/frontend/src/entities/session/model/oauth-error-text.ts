import type { ParseKeys } from 'i18next';

const OAUTH_ERROR_KEYS = {
  account_not_linked: 'errors:oauth.account_not_linked',
  signup_disabled: 'errors:oauth.signup_disabled',
  email_not_found: 'errors:oauth.email_not_verified',
  email_not_verified: 'errors:oauth.email_not_verified',
  account_already_linked_to_different_user: 'errors:oauth.account_already_linked_to_different_user',
} as const satisfies Record<string, ParseKeys<['errors']>>;

const FALLBACK_KEY = 'errors:oauth.FALLBACK' as const satisfies ParseKeys<['errors']>;

type OAuthErrorKey = (typeof OAUTH_ERROR_KEYS)[keyof typeof OAUTH_ERROR_KEYS] | typeof FALLBACK_KEY;

/** Turns an OAuth error code from the `error` query parameter into an i18n key. */
export function oauthErrorText(code: string | null | undefined): OAuthErrorKey {
  if (code && code in OAUTH_ERROR_KEYS)
    return OAUTH_ERROR_KEYS[code as keyof typeof OAUTH_ERROR_KEYS];
  return FALLBACK_KEY;
}
