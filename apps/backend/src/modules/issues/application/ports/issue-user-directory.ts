/** The part of a user that the issue card shows. */
export interface IssueUser {
  userId: string;
  name: string;
  avatarUrl: string | null;
}

/** Read access to the users of issues. Deleted users are never returned. */
export abstract class IssueUserDirectory {
  abstract findByIds(ids: readonly string[]): Promise<IssueUser[]>;
}
