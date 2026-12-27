import { type NotificationsResponse, notificationsResponseSchema } from '@takt/contracts';
import type { NotificationList } from '../application/use-cases/list-notifications.use-case.js';

/** Builds the body of the notification list. */
export function toNotificationsResponse(list: NotificationList): NotificationsResponse {
  return notificationsResponseSchema.parse({
    notifications: list.notifications.map((view) => {
      const { notification } = view;
      return {
        // A status change has `from` and `to` here, and an arrhythmia has `score`.
        ...notification.payload,
        id: notification.id,
        type: notification.type,
        createdAt: notification.createdAt.toISOString(),
        readAt: notification.readAt?.toISOString() ?? null,
        ...('sprint' in view ? { sprint: view.sprint } : { actor: view.actor, issue: view.issue }),
      };
    }),
    unreadCount: list.unreadCount,
  });
}
