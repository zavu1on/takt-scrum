import {
  type Avatar,
  ExternalAvatar,
  STORED_AVATAR_URL_PREFIX,
  StoredAvatar,
} from '../domain/avatar.js';
import { Locales, Themes } from '../domain/preferences.js';
import { UserProfile } from '../domain/user-profile.js';

/** The columns of `users` and the credential check that the mapper needs. */
export interface UserProfileRow {
  id: string;
  email: string;
  name: string;
  timezone: string;
  locale: string;
  theme: string;
  avatarUrl: string | null;
  deletedAt: Date | null;
  accounts: { providerId: string }[];
}

export const CREDENTIAL_PROVIDER_ID = 'credential';

function toAvatar(url: string | null): Avatar | null {
  if (url === null) return null;
  return url.startsWith(STORED_AVATAR_URL_PREFIX)
    ? new StoredAvatar(url.slice(STORED_AVATAR_URL_PREFIX.length))
    : new ExternalAvatar(url);
}

function toEnum<T extends string>(values: Record<string, T>, raw: string, fallback: T): T {
  return Object.values(values).find((value) => value === raw) ?? fallback;
}

export const userProfileMapper = {
  toDomain(row: UserProfileRow): UserProfile {
    return UserProfile.restore({
      id: row.id,
      email: row.email,
      name: row.name,
      timezone: row.timezone,
      locale: toEnum(Locales, row.locale, Locales.Ru),
      theme: toEnum(Themes, row.theme, Themes.System),
      avatar: toAvatar(row.avatarUrl),
      hasPassword: row.accounts.some((account) => account.providerId === CREDENTIAL_PROVIDER_ID),
      deletedAt: row.deletedAt,
    });
  },

  /** The columns that a profile owns. Password state lives in `accounts` and is not written. */
  toColumns(profile: UserProfile) {
    return {
      name: profile.name.value,
      timezone: profile.timezone.value,
      locale: profile.locale,
      theme: profile.theme,
      avatarUrl: profile.avatar?.url ?? null,
      deletedAt: profile.deletedAt,
    };
  },
};
