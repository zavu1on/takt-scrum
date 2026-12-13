import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCurrentUser } from '@/entities/session';
import { i18n, LOCALE_STORAGE_KEY, resolveGuestLocale } from '@/shared/i18n';

/**
 * Chooses the interface language and keeps `<html lang>` and `localStorage` in line with it.
 * A signed-in user gets the profile language, a guest gets the stored choice or the browser language.
 */
export function LocaleSync() {
  // The hook only re-renders this component when the language changes.
  const { i18n: reactive } = useTranslation();
  const { data: user } = useCurrentUser();
  // Read once: later the guest changes the language through the switcher, which also stores it.
  const [guestLocale] = useState(() =>
    resolveGuestLocale(localStorage.getItem(LOCALE_STORAGE_KEY), navigator.languages),
  );
  const target = user?.locale ?? guestLocale;

  // The global instance is used here because the one from the hook changes identity with the language.
  useEffect(() => {
    void i18n.changeLanguage(target);
  }, [target]);

  const current = reactive.language;
  useEffect(() => {
    document.documentElement.lang = current;
    localStorage.setItem(LOCALE_STORAGE_KEY, current);
  }, [current]);

  return null;
}
