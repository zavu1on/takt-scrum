import { notificationsResponseSchema } from '@takt/contracts';
import { queryOptions } from '@tanstack/react-query';
import { apiFetch } from '@/shared/api/http';

export const notificationKeys = {
  all: ['notifications'] as const,
  list: (organizationId: string) => [...notificationKeys.all, organizationId] as const,
};

/**
 * Loads the newest notifications of the organization and the number of unread ones.
 * They are read again every minute while the tab is visible, and when the user returns to it.
 */
export const notificationsQuery = (organizationId: string) =>
  queryOptions({
    queryKey: notificationKeys.list(organizationId),
    queryFn: () =>
      apiFetch(`/organizations/${organizationId}/notifications`, {
        schema: notificationsResponseSchema,
      }),
    staleTime: 0,
    refetchInterval: 60_000,
  });
