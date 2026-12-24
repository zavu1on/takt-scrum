import type { Notification, NotificationsResponse } from '@takt/contracts';
import type { QueryClient } from '@tanstack/react-query';
import { notificationKeys } from '@/entities/notification';

/** The mutation key of every read mark in the organization. */
export const readMutationKey = (organizationId: string) =>
  ['read-notifications', organizationId] as const;

/** What one optimistic mark has changed, so a failure undoes only that. */
export interface ReadChange {
  ids: Set<string>;
  readAt: string;
  /** How much the mark took off the unread count. */
  counted: number;
}

/**
 * Marks the matching unread notifications as read in the cache. Running reads are cancelled first,
 * because their answers do not know about the mark yet.
 * @param unreadAfter The unread count after the mark, from the changed list and the number of marked rows.
 */
export async function markReadInCache(
  queryClient: QueryClient,
  organizationId: string,
  matches: (notification: Notification) => boolean,
  unreadAfter: (data: NotificationsResponse, marked: number) => number,
): Promise<ReadChange> {
  const queryKey = notificationKeys.list(organizationId);
  await queryClient.cancelQueries({ queryKey });
  const change: ReadChange = { ids: new Set(), readAt: new Date().toISOString(), counted: 0 };
  queryClient.setQueryData<NotificationsResponse>(queryKey, (data) => {
    if (!data) return data;
    const notifications = data.notifications.map((item) => {
      if (item.readAt !== null || !matches(item)) return item;
      change.ids.add(item.id);
      return { ...item, readAt: change.readAt };
    });
    const unreadCount = Math.max(0, unreadAfter({ ...data, notifications }, change.ids.size));
    change.counted = data.unreadCount - unreadCount;
    return { notifications, unreadCount };
  });
  return change;
}

/** Puts back what the mark changed. A snapshot would also undo the marks made after it. */
export function undoReadInCache(
  queryClient: QueryClient,
  organizationId: string,
  { ids, readAt, counted }: ReadChange,
) {
  queryClient.setQueryData<NotificationsResponse>(notificationKeys.list(organizationId), (data) => {
    if (!data) return data;
    let restored = 0;
    const notifications = data.notifications.map((item) => {
      if (!ids.has(item.id) || item.readAt !== readAt) return item;
      restored += 1;
      return { ...item, readAt: null };
    });
    // If a newer answer of the server has replaced the rows, its count is already right.
    const unreadCount = data.unreadCount + (restored === ids.size ? counted : restored);
    return { notifications, unreadCount };
  });
}

/**
 * Reads the notifications again after the last running mark. An earlier read would bring back the
 * unread state of the marks that the server has not saved yet.
 */
export function refreshAfterRead(queryClient: QueryClient, organizationId: string) {
  // The settled mutation still counts as running here.
  if (queryClient.isMutating({ mutationKey: readMutationKey(organizationId) }) > 1) return;
  void queryClient.invalidateQueries({ queryKey: notificationKeys.list(organizationId) });
}
