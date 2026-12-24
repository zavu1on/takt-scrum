import type { ReadAllNotificationsRequest } from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { apiFetch } from '@/shared/api/http';
import {
  markReadInCache,
  readMutationKey,
  refreshAfterRead,
  undoReadInCache,
} from '../model/optimistic-read';

/**
 * Sends `POST .../notifications/read-all`. `through` is the newest notification the user has on
 * the screen, so one that has not been shown yet stays unread.
 */
export function useMarkAllNotificationsRead(organizationId: string) {
  const queryClient = useQueryClient();
  const { t } = useTranslation('notifications');

  return useMutation({
    mutationKey: readMutationKey(organizationId),
    mutationFn: (through: string) =>
      apiFetch(`/organizations/${organizationId}/notifications/read-all`, {
        method: 'POST',
        body: { through } satisfies ReadAllNotificationsRequest,
        schema: z.void(),
      }),
    onMutate: (through) =>
      markReadInCache(
        queryClient,
        organizationId,
        // UUID v7 ids grow with time, so their text order is the order of creation.
        (item) => item.id <= through,
        // The server also marks the older ones that the list does not hold.
        (data) => data.notifications.filter((item) => item.readAt === null).length,
      ),
    onError: (_error, _through, change) => {
      if (change) undoReadInCache(queryClient, organizationId, change);
      toast.error(t('markAllFailed'));
    },
    onSettled: () => refreshAfterRead(queryClient, organizationId),
  });
}
