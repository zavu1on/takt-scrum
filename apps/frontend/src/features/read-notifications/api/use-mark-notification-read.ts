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
 * Sends `PUT .../notifications/:id/read`. The mark shows at once and goes back when the server
 * refuses. The callbacks belong to the mutation, so they also run after the row has gone.
 */
export function useMarkNotificationRead(organizationId: string) {
  const queryClient = useQueryClient();
  const { t } = useTranslation('notifications');

  return useMutation({
    mutationKey: readMutationKey(organizationId),
    mutationFn: (notificationId: string) =>
      apiFetch(`/organizations/${organizationId}/notifications/${notificationId}/read`, {
        method: 'PUT',
        schema: z.void(),
      }),
    onMutate: (notificationId) =>
      markReadInCache(
        queryClient,
        organizationId,
        (item) => item.id === notificationId,
        (data, marked) => data.unreadCount - marked,
      ),
    onError: (_error, _notificationId, change) => {
      if (change) undoReadInCache(queryClient, organizationId, change);
      toast.error(t('markFailed'));
    },
    onSettled: () => refreshAfterRead(queryClient, organizationId),
  });
}
