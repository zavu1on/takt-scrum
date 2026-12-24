import { type NotificationsResponse, notificationsResponseSchema } from '@takt/contracts';
import type { NotificationList } from '../application/use-cases/list-notifications.use-case.js';

/** Builds the body of the notification list. */
export function toNotificationsResponse(list: NotificationList): NotificationsResponse {
  return notificationsResponseSchema.parse({
    notifications: list.notifications.map(({ notification, issue, actor }) => ({
      // Only a status change has a payload: `from` and `to`.
      ...notification.payload,
      id: notification.id,
      type: notification.type,
      createdAt: notification.createdAt.toISOString(),
      readAt: notification.readAt?.toISOString() ?? null,
      actor,
      issue,
    })),
    unreadCount: list.unreadCount,
  });
}
