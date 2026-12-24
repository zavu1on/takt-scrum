/** The author of the action of a notification. */
export interface NotificationUser {
  userId: string;
  name: string;
  avatarUrl: string | null;
}

/** Read access to the authors of notifications. Deleted users are never returned. */
export abstract class NotificationUsers {
  abstract findByIds(ids: readonly string[]): Promise<NotificationUser[]>;
}
