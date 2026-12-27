/** A person as the digest names them. */
export interface CheckInUser {
  userId: string;
  name: string;
  avatarUrl: string | null;
}

/** Read access to the authors of check-ins. Deleted users are never returned. */
export abstract class CheckInUsers {
  abstract findByIds(ids: readonly string[]): Promise<CheckInUser[]>;
}
