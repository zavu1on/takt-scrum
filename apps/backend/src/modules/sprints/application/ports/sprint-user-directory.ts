/** The part of a user that the scope log shows. */
export interface SprintUser {
  userId: string;
  name: string;
  avatarUrl: string | null;
}

/** Read access to the authors of scope changes. Deleted users are never returned. */
export abstract class SprintUserDirectory {
  abstract findByIds(ids: readonly string[]): Promise<SprintUser[]>;
}
