import {
  NotificationRepository,
  type RemovedNotifications,
  type VisibleNotifications,
} from '../application/ports/notification.repository.js';
import type { Notification } from '../domain/notification.js';

/** The unique key of the table. A notification without a day has no such limit. */
function isSameOfDay(stored: Notification, added: Notification): boolean {
  return (
    added.day !== null &&
    stored.userId === added.userId &&
    stored.type === added.type &&
    stored.entityId === added.entityId &&
    stored.day?.toString() === added.day.toString()
  );
}

/** Fake of the repository port for unit tests. */
export class InMemoryNotificationRepository extends NotificationRepository {
  private readonly stored: Notification[] = [];

  add(notifications: readonly Notification[]): Promise<void> {
    for (const added of notifications) {
      if (!this.stored.some((item) => isSameOfDay(item, added))) this.stored.push(added);
    }
    return Promise.resolve();
  }

  latest(visible: VisibleNotifications, limit: number): Promise<Notification[]> {
    // Ids are UUID v7, so their text order is the order of creation.
    const newestFirst = this.visible(visible).toSorted((a, b) => b.id.localeCompare(a.id));
    return Promise.resolve(newestFirst.slice(0, limit));
  }

  countUnread(visible: VisibleNotifications): Promise<number> {
    return Promise.resolve(this.visible(visible).filter((item) => item.readAt === null).length);
  }

  findOwn(id: string, userId: string, organizationId: string): Promise<Notification | null> {
    const own = this.stored.find(
      (item) => item.id === id && item.userId === userId && item.organizationId === organizationId,
    );
    return Promise.resolve(own ?? null);
  }

  /** Notifications are stored by reference, so the change is already saved. */
  saveRead(): Promise<void> {
    return Promise.resolve();
  }

  markReadThrough(visible: VisibleNotifications, through: string, readAt: Date): Promise<void> {
    for (const item of this.visible(visible)) {
      if (item.id <= through) item.markRead(readAt);
    }
    return Promise.resolve();
  }

  remove(removed: RemovedNotifications): Promise<void> {
    const isRemoved = (item: Notification) => {
      if ('commentId' in removed) return item.commentId === removed.commentId;
      if ('issueId' in removed) return item.entityId === removed.issueId;
      return (
        item.organizationId === removed.organizationId && removed.userIds.includes(item.userId)
      );
    };
    for (let index = this.stored.length - 1; index >= 0; index -= 1) {
      if (isRemoved(this.stored[index]!)) this.stored.splice(index, 1);
    }
    return Promise.resolve();
  }

  private visible({ userId, organizationId, projectIds }: VisibleNotifications): Notification[] {
    return this.stored.filter(
      (item) =>
        item.userId === userId &&
        item.organizationId === organizationId &&
        projectIds.includes(item.projectId),
    );
  }
}
