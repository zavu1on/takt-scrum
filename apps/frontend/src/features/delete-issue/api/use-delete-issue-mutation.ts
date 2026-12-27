import type { BacklogResponse } from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { issueKeys } from '@/entities/issue';
import { notificationKeys } from '@/entities/notification';
import { projectKeys } from '@/entities/project';
import { pulseKeys } from '@/entities/pulse';
import { sprintKeys } from '@/entities/sprint';
import { ApiRequestError, apiFetch } from '@/shared/api/http';

/**
 * Sends `DELETE .../issues/:issueKey`. The mutation is not optimistic: the dialog waits for the
 * answer. After `204` the card and its row leave the cache, the backlog, the board, the home, the
 * Pulse and the notifications are read again and a toast says the issue is deleted. A `404` means
 * the issue is already gone, so the card, the backlog, the home, the Pulse and the notifications
 * are read again and the panel shows «Задача не найдена».
 */
export function useDeleteIssueMutation(
  organizationId: string,
  projectKey: string,
  issueKey: string,
) {
  const { t } = useTranslation('issue');
  const queryClient = useQueryClient();
  const detailKey = issueKeys.detail(organizationId, projectKey, issueKey);
  const backlogKey = issueKeys.backlog(organizationId, projectKey);
  const boardKey = issueKeys.board(organizationId, projectKey);
  const mineKey = issueKeys.mine(organizationId);
  const activeSprintsKey = sprintKeys.active(organizationId);
  // The server deletes the notifications of a deleted issue.
  const notificationsKey = notificationKeys.list(organizationId);

  return useMutation<void, Error, void>({
    mutationFn: () =>
      apiFetch(
        `/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/issues/${encodeURIComponent(issueKey)}`,
        { method: 'DELETE', schema: z.void() },
      ),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: detailKey });
      // The row leaves the cache at once, so the first row is already right when the focus lands.
      queryClient.setQueryData<BacklogResponse>(
        backlogKey,
        (backlog) =>
          backlog && {
            ...backlog,
            sections: backlog.sections.map((section) => ({
              ...section,
              issues: section.issues.filter(({ key }) => key !== issueKey),
            })),
          },
      );
      void queryClient.invalidateQueries({ queryKey: backlogKey });
      void queryClient.invalidateQueries({ queryKey: boardKey });
      void queryClient.invalidateQueries({ queryKey: mineKey });
      void queryClient.invalidateQueries({ queryKey: activeSprintsKey });
      void queryClient.invalidateQueries({ queryKey: notificationsKey });
      void queryClient.invalidateQueries({ queryKey: pulseKeys.all(organizationId) });
      toast.success(t('delete.deleted', { key: issueKey }));
    },
    onError: (error) => {
      if (!(error instanceof ApiRequestError)) return;
      if (error.status === 404) {
        void queryClient.invalidateQueries({ queryKey: detailKey });
        void queryClient.invalidateQueries({ queryKey: backlogKey });
        void queryClient.invalidateQueries({ queryKey: mineKey });
        void queryClient.invalidateQueries({ queryKey: activeSprintsKey });
        void queryClient.invalidateQueries({ queryKey: notificationsKey });
        void queryClient.invalidateQueries({ queryKey: pulseKeys.all(organizationId) });
      }
      // The role could have changed, so the cached permissions of the project are stale.
      if (error.status === 403) {
        void queryClient.invalidateQueries({
          queryKey: projectKeys.detail(organizationId, projectKey),
        });
      }
    },
  });
}
