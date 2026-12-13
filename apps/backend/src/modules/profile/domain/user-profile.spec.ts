import { describe, expect, it } from 'vitest';
import { AvatarKinds, ExternalAvatar, StoredAvatar } from './avatar.js';
import { Locales, Themes } from './preferences.js';
import { EmailProof, PasswordProof } from './deletion-proof.js';
import {
  DeletionEmailMismatchError,
  DeletionPasswordInvalidError,
  DeletionReauthRequiredError,
  InvalidDisplayNameError,
  InvalidTimeZoneError,
} from './profile.errors.js';
import { UserProfile } from './user-profile.js';

const ANNA_ID = '0190a000-0000-7000-8000-000000000001';

function aUserProfile(overrides: Partial<Parameters<typeof UserProfile.restore>[0]> = {}) {
  return UserProfile.restore({
    id: ANNA_ID,
    email: 'anna@example.com',
    name: 'Анна',
    timezone: 'Europe/Moscow',
    locale: Locales.Ru,
    theme: Themes.System,
    avatar: null,
    hasPassword: true,
    deletedAt: null,
    ...overrides,
  });
}

describe('DisplayName', () => {
  it('trims spaces around the name', () => {
    const profile = aUserProfile().rename('  Анна Ковалёва ');

    expect(profile.name.value).toBe('Анна Ковалёва');
  });

  it('accepts a name of 1 character', () => {
    expect(aUserProfile().rename('А').name.value).toBe('А');
  });

  it('accepts a name of 64 characters', () => {
    const name = 'а'.repeat(64);

    expect(aUserProfile().rename(name).name.value).toBe(name);
  });

  it('rejects a name that is empty after trimming', () => {
    expect(() => aUserProfile().rename('   ')).toThrow(InvalidDisplayNameError);
  });

  it('rejects a name of 65 characters', () => {
    expect(() => aUserProfile().rename('а'.repeat(65))).toThrow(InvalidDisplayNameError);
  });
});

describe('TimeZone', () => {
  it('accepts an IANA time zone name', () => {
    expect(aUserProfile().changeTimeZone('Asia/Tokyo').timezone.value).toBe('Asia/Tokyo');
  });

  it('accepts UTC', () => {
    expect(aUserProfile().changeTimeZone('UTC').timezone.value).toBe('UTC');
  });

  it('rejects an unknown time zone', () => {
    expect(() => aUserProfile().changeTimeZone('Mars/Olympus')).toThrow(InvalidTimeZoneError);
  });
});

describe('UserProfile', () => {
  it('changes the locale and the theme', () => {
    const profile = aUserProfile().changeLocale(Locales.En).changeTheme(Themes.Dark);

    expect(profile.locale).toBe(Locales.En);
    expect(profile.theme).toBe(Themes.Dark);
  });

  it('keeps the other fields when one field changes', () => {
    const avatar = new ExternalAvatar('https://avatars.githubusercontent.com/u/1');
    const before = aUserProfile({ avatar });

    const after = before.changeTheme(Themes.Dark);

    expect(after.id).toBe(ANNA_ID);
    expect(after.email).toBe('anna@example.com');
    expect(after.name.value).toBe('Анна');
    expect(after.timezone.value).toBe('Europe/Moscow');
    expect(after.locale).toBe(Locales.Ru);
    expect(after.avatar).toBe(avatar);
    expect(after.hasPassword).toBe(true);
    expect(after.deletedAt).toBeNull();
  });

  it('does not change the original profile', () => {
    const before = aUserProfile();

    before.rename('Борис');

    expect(before.name.value).toBe('Анна');
  });
});

describe('UserProfile creation', () => {
  it('starts with the system theme, no avatar and not deleted', () => {
    const profile = UserProfile.create({
      id: ANNA_ID,
      email: 'anna@example.com',
      name: ' Анна ',
      timezone: 'Europe/Moscow',
      locale: Locales.En,
      hasPassword: false,
    });

    expect(profile.name.value).toBe('Анна');
    expect(profile.locale).toBe(Locales.En);
    expect(profile.theme).toBe(Themes.System);
    expect(profile.avatar).toBeNull();
    expect(profile.deletedAt).toBeNull();
  });

  it('rejects an invalid name', () => {
    expect(() =>
      UserProfile.create({
        id: ANNA_ID,
        email: 'a@example.com',
        name: '',
        timezone: 'UTC',
        locale: Locales.Ru,
        hasPassword: true,
      }),
    ).toThrow(InvalidDisplayNameError);
  });

  it('restores a stored name without checking the length rule', () => {
    expect(aUserProfile({ name: 'а'.repeat(100) }).name.value).toHaveLength(100);
  });
});

describe('Avatar', () => {
  it('gives a stored avatar an address under /api/avatars/', () => {
    expect(new StoredAvatar('abc').url).toBe('/api/avatars/abc');
  });

  it('gives an external avatar its own address', () => {
    expect(new ExternalAvatar('https://example.com/a.png').url).toBe('https://example.com/a.png');
  });
});

describe('Avatar replacement', () => {
  it('tells the kind of each avatar variant', () => {
    expect(new StoredAvatar('abc').kind).toBe(AvatarKinds.Stored);
    expect(new ExternalAvatar('https://example.com/a.png').kind).toBe(AvatarKinds.External);
  });

  it('sets the first stored avatar and has nothing to delete from the storage', () => {
    const result = aUserProfile().replaceAvatar(new StoredAvatar('new'));

    expect(result.profile.avatar?.url).toBe('/api/avatars/new');
    expect(result.previous).toBeNull();
  });

  it('returns the previous stored avatar so that its file can be deleted', () => {
    const before = aUserProfile({ avatar: new StoredAvatar('old') });

    const result = before.replaceAvatar(new StoredAvatar('new'));

    expect(result.profile.avatar?.url).toBe('/api/avatars/new');
    expect(result.previous?.avatarId).toBe('old');
  });

  it('replaces an external avatar and has nothing to delete from the storage', () => {
    const before = aUserProfile({ avatar: new ExternalAvatar('https://example.com/a.png') });

    const result = before.replaceAvatar(new StoredAvatar('new'));

    expect(result.profile.avatar?.url).toBe('/api/avatars/new');
    expect(result.previous).toBeNull();
  });

  it('does not change the original profile', () => {
    const before = aUserProfile({ avatar: new StoredAvatar('old') });

    before.replaceAvatar(new StoredAvatar('new'));

    expect(before.avatar?.url).toBe('/api/avatars/old');
  });
});

describe('Avatar removal', () => {
  it('removes a stored avatar and returns it so that its file can be deleted', () => {
    const result = aUserProfile({ avatar: new StoredAvatar('old') }).removeAvatar();

    expect(result.profile.avatar).toBeNull();
    expect(result.previous?.avatarId).toBe('old');
  });

  it('removes an external avatar and has nothing to delete from the storage', () => {
    const before = aUserProfile({ avatar: new ExternalAvatar('https://example.com/a.png') });

    const result = before.removeAvatar();

    expect(result.profile.avatar).toBeNull();
    expect(result.previous).toBeNull();
  });

  it('accepts a profile without avatar', () => {
    const result = aUserProfile().removeAvatar();

    expect(result.profile.avatar).toBeNull();
    expect(result.previous).toBeNull();
  });
});

describe('Account deletion with a password', () => {
  const now = new Date('2026-05-01T12:00:00Z');

  it('marks the account deleted when the password is verified', () => {
    const result = aUserProfile({ hasPassword: true }).delete(new PasswordProof(true), now);

    expect(result.deletedAt).toEqual(now);
  });

  it('keeps the email, the name and the sign-in methods of a deleted account', () => {
    const result = aUserProfile({ hasPassword: true }).delete(new PasswordProof(true), now);

    expect(result.email).toBe('anna@example.com');
    expect(result.name.value).toBe('Анна');
    expect(result.hasPassword).toBe(true);
  });

  it('rejects a password that is not verified', () => {
    expect(() => aUserProfile({ hasPassword: true }).delete(new PasswordProof(false), now)).toThrow(
      DeletionPasswordInvalidError,
    );
  });

  it('rejects an email proof from a user who has a password', () => {
    const proof = new EmailProof('anna@example.com', now);

    expect(() => aUserProfile({ hasPassword: true }).delete(proof, now)).toThrow(
      DeletionPasswordInvalidError,
    );
  });
});

describe('Account deletion without a password', () => {
  const now = new Date('2026-05-01T12:00:00Z');
  const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 60 * 60 * 1000);
  const boris = (email = 'Boris@Example.com') => aUserProfile({ hasPassword: false, email });

  it('marks the account deleted for the same email and a fresh session', () => {
    const result = boris('anna@example.com').delete(
      new EmailProof('anna@example.com', hoursAgo(1)),
      now,
    );

    expect(result.deletedAt).toEqual(now);
  });

  it('compares the email without case', () => {
    const result = boris('Boris@Example.com').delete(
      new EmailProof('boris@example.com', hoursAgo(1)),
      now,
    );

    expect(result.deletedAt).toEqual(now);
  });

  it('rejects an email of another user', () => {
    expect(() => boris().delete(new EmailProof('anna@example.com', hoursAgo(1)), now)).toThrow(
      DeletionEmailMismatchError,
    );
  });

  it('accepts a session that is exactly 24 hours old', () => {
    const result = boris('anna@example.com').delete(
      new EmailProof('anna@example.com', hoursAgo(24)),
      now,
    );

    expect(result.deletedAt).toEqual(now);
  });

  it('requires a new sign-in when the session is older than 24 hours', () => {
    expect(() =>
      boris('anna@example.com').delete(new EmailProof('anna@example.com', hoursAgo(25)), now),
    ).toThrow(DeletionReauthRequiredError);
  });

  it('checks the email before the age of the session', () => {
    expect(() => boris().delete(new EmailProof('anna@example.com', hoursAgo(25)), now)).toThrow(
      DeletionEmailMismatchError,
    );
  });

  it('rejects a password proof from a user who has no password', () => {
    expect(() => boris().delete(new PasswordProof(true), now)).toThrow(DeletionEmailMismatchError);
  });
});
