import type { Locale } from '@takt/contracts';

const DEFAULT_LOCALE: Locale = 'ru';

function isLocale(value: string | null): value is Locale {
  return value === 'ru' || value === 'en';
}

/**
 * Picks the interface language of a guest.
 * @param stored The language the guest chose earlier in this browser, or `null`.
 * @param navigatorLanguages Browser languages in the order of preference.
 * @returns The stored choice, else the first browser language that is `ru` or `en`, else `ru`.
 */
export function resolveGuestLocale(
  stored: string | null,
  navigatorLanguages: readonly string[],
): Locale {
  if (isLocale(stored)) return stored;
  for (const tag of navigatorLanguages) {
    const language = tag.toLowerCase().split('-')[0];
    if (isLocale(language ?? null)) return language as Locale;
  }
  return DEFAULT_LOCALE;
}

/** Narrows the language code of i18next to a supported locale, with `ru` as the fallback. */
export function toLocale(language: string): Locale {
  return resolveGuestLocale(null, [language]);
}
