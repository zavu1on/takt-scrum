/** The part of a user that this context may read. */
export interface DirectoryUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  locale: string;
  timezone: string;
  emailVerified: boolean;
}

/** Read access to users. Deleted users are never returned. */
export abstract class UserDirectory {
  abstract findByIds(ids: readonly string[]): Promise<DirectoryUser[]>;
  /** Matches the email without regard to case. */
  abstract findByEmail(email: string): Promise<DirectoryUser | null>;
}
