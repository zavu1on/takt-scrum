import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { resolveGuestLocale } from './resolve-guest-locale';
import { resources } from './resources';

export const LOCALE_STORAGE_KEY = 'takt-locale';

function readStoredLocale(): string | null {
  try {
    return localStorage.getItem(LOCALE_STORAGE_KEY);
  } catch {
    return null;
  }
}

// The dictionaries are bundled and `initAsync` is off, so the first render already has the language.
export const i18n = createInstance();

void i18n.use(initReactI18next).init({
  resources,
  lng: resolveGuestLocale(readStoredLocale(), navigator.languages),
  fallbackLng: 'ru',
  supportedLngs: ['ru', 'en'],
  defaultNS: 'common',
  ns: Object.keys(resources.ru),
  interpolation: { escapeValue: false },
  initAsync: false,
});
