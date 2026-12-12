import enAccount from './locales/en/account.json';
import enAuth from './locales/en/auth.json';
import enCommon from './locales/en/common.json';
import enErrors from './locales/en/errors.json';
import enProfile from './locales/en/profile.json';
import enSecurity from './locales/en/security.json';
import ruAccount from './locales/ru/account.json';
import ruAuth from './locales/ru/auth.json';
import ruCommon from './locales/ru/common.json';
import ruErrors from './locales/ru/errors.json';
import ruProfile from './locales/ru/profile.json';
import ruSecurity from './locales/ru/security.json';

/** All dictionaries by language and namespace. They are bundled statically, there are few of them. */
export const resources = {
  ru: {
    common: ruCommon,
    account: ruAccount,
    auth: ruAuth,
    profile: ruProfile,
    security: ruSecurity,
    errors: ruErrors,
  },
  en: {
    common: enCommon,
    account: enAccount,
    auth: enAuth,
    profile: enProfile,
    security: enSecurity,
    errors: enErrors,
  },
} as const;
