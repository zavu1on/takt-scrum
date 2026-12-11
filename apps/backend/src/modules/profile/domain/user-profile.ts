import { type Avatar, StoredAvatar } from './avatar.js';
import { type DeletionProof, EmailProof, PasswordProof } from './deletion-proof.js';
import { DisplayName } from './display-name.js';
import { type Locales, Themes } from './preferences.js';
import {
  DeletionEmailMismatchError,
  DeletionPasswordInvalidError,
  DeletionReauthRequiredError,
} from './profile.errors.js';
import { TimeZone } from './time-zone.js';

const DELETION_SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface UserProfileState {
  id: string;
  email: string;
  name: DisplayName;
  timezone: TimeZone;
  locale: Locales;
  theme: Themes;
  avatar: Avatar | null;
  hasPassword: boolean;
  deletedAt: Date | null;
}

/** Result of an avatar change. `previous` is `null` when no uploaded file was replaced. */
export interface AvatarChange {
  profile: UserProfile;
  previous: StoredAvatar | null;
}

/** Profile of a user. Every change returns a new object and keeps the other fields. */
export class UserProfile {
  private constructor(private readonly state: UserProfileState) {}

  /**
   * Creates a profile of a new user: system theme, no avatar, not deleted.
   * @throws InvalidDisplayNameError
   * @throws InvalidTimeZoneError
   */
  static create(input: {
    id: string;
    email: string;
    name: string;
    timezone: string;
    locale: Locales;
    hasPassword: boolean;
  }): UserProfile {
    return new UserProfile({
      ...input,
      name: DisplayName.create(input.name),
      timezone: TimeZone.create(input.timezone),
      theme: Themes.System,
      avatar: null,
      deletedAt: null,
    });
  }

  /** Restores a profile from storage. Creation rules are not checked again. */
  static restore(
    input: Omit<UserProfileState, 'name' | 'timezone'> & { name: string; timezone: string },
  ): UserProfile {
    return new UserProfile({
      ...input,
      name: DisplayName.restore(input.name),
      timezone: TimeZone.restore(input.timezone),
    });
  }

  get id() {
    return this.state.id;
  }
  get email() {
    return this.state.email;
  }
  get name() {
    return this.state.name;
  }
  get timezone() {
    return this.state.timezone;
  }
  get locale() {
    return this.state.locale;
  }
  get theme() {
    return this.state.theme;
  }
  get avatar() {
    return this.state.avatar;
  }
  get hasPassword() {
    return this.state.hasPassword;
  }
  get deletedAt() {
    return this.state.deletedAt;
  }

  rename(name: string): UserProfile {
    return this.with({ name: DisplayName.create(name) });
  }

  changeTimeZone(timezone: string): UserProfile {
    return this.with({ timezone: TimeZone.create(timezone) });
  }

  changeLocale(locale: Locales): UserProfile {
    return this.with({ locale });
  }

  changeTheme(theme: Themes): UserProfile {
    return this.with({ theme });
  }

  /**
   * Sets a new uploaded avatar.
   * @returns the new profile and the previous uploaded avatar, whose file must be deleted
   */
  replaceAvatar(avatar: StoredAvatar): AvatarChange {
    return { profile: this.with({ avatar }), previous: this.storedAvatar() };
  }

  /**
   * Removes the avatar of any kind.
   * @returns the new profile and the previous uploaded avatar, whose file must be deleted
   */
  removeAvatar(): AvatarChange {
    return { profile: this.with({ avatar: null }), previous: this.storedAvatar() };
  }

  /**
   * Marks the account deleted. Email, name and sign-in methods stay, so the email remains taken.
   * A user with a password must give the password. A user without one must give the own email
   * and a session that is at most 24 hours old.
   * @throws DeletionPasswordInvalidError
   * @throws DeletionEmailMismatchError
   * @throws DeletionReauthRequiredError
   */
  delete(proof: DeletionProof, now: Date): UserProfile {
    if (this.state.hasPassword) {
      if (!(proof instanceof PasswordProof) || !proof.verified) {
        throw new DeletionPasswordInvalidError('The password does not confirm the deletion');
      }
    } else {
      if (
        !(proof instanceof EmailProof) ||
        proof.email.toLowerCase() !== this.state.email.toLowerCase()
      ) {
        throw new DeletionEmailMismatchError('The email does not match the account');
      }
      if (now.getTime() - proof.sessionCreatedAt.getTime() > DELETION_SESSION_MAX_AGE_MS) {
        throw new DeletionReauthRequiredError('The session is too old to delete the account');
      }
    }
    return this.with({ deletedAt: now });
  }

  private storedAvatar(): StoredAvatar | null {
    return this.state.avatar instanceof StoredAvatar ? this.state.avatar : null;
  }

  private with(change: Partial<UserProfileState>): UserProfile {
    return new UserProfile({ ...this.state, ...change });
  }
}
