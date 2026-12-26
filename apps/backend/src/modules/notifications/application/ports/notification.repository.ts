import type { Notification } from '../../domain/notification.js';

/**
 * The notifications a user can see in one organization. The list, the unread count and "read all"
 * use the same condition, so they never disagree.
 */
export interface VisibleNotifications {
  userId: string;
  organizationId: string;
  projectIds: readonly string[];
}

/** The notifications that disappear together: the content is gone or the recipient left. */
export type RemovedNotifications =
  /** All notifications about an issue, also those about its comments. */
  | { issueId: string }
  /** The notifications about one comment. */
  | { commentId: string }
  /** The notifications of users in one organization. */
  | { organizationId: string; userIds: readonly string[] };

/** Storage of notifications. */
export abstract class NotificationRepository {
  /**
   * Saves new notifications. An empty list is allowed. A notification with a day is skipped when
   * its user already has one of this kind about this entity for that day.
   */
  abstract add(notifications: readonly Notification[]): Promise<void>;

  /** @returns at most `limit` notifications, the newest first */
  abstract latest(visible: VisibleNotifications, limit: number): Promise<Notification[]>;

  /** @returns the number of all unread notifications, also of those `latest` leaves out */
  abstract countUnread(visible: VisibleNotifications): Promise<number>;

  /** @returns the notification of this user in this organization, or `null` when there is none */
  abstract findOwn(
    id: string,
    userId: string,
    organizationId: string,
  ): Promise<Notification | null>;

  /** Saves the time of reading. A time that is already stored stays. */
  abstract saveRead(notification: Notification): Promise<void>;

  /**
   * Marks the unread notifications up to `through` as read. It compares ids, so `through` may name
   * a notification that is already deleted.
   */
  abstract markReadThrough(
    visible: VisibleNotifications,
    through: string,
    readAt: Date,
  ): Promise<void>;

  /** Deletes the rows for all recipients, read ones too. */
  abstract remove(removed: RemovedNotifications): Promise<void>;
}
