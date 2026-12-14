import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { commentKeys, commentsPath, type IssueComment } from '@/entities/comment';
import { ApiRequestError, apiFetch } from '@/shared/api/http';

/**
 * Sends `DELETE .../comments/:commentId`. The comment leaves the cached list when the server
 * answers `204`. A failure shows a toast and keeps the comment, and a `404` reads the list again.
 */
export function useDeleteCommentMutation(
  organizationId: string,
  projectKey: string,
  issueKey: string,
  commentId: string,
) {
  const { t } = useTranslation('issue');
  const queryClient = useQueryClient();
  const listKey = commentKeys.list(organizationId, projectKey, issueKey);

  return useMutation<void, Error, void>({
    mutationFn: () =>
      apiFetch(commentsPath(organizationId, projectKey, issueKey, commentId), {
        method: 'DELETE',
        schema: z.void(),
      }),
    onSuccess: () => {
      queryClient.setQueryData<IssueComment[]>(listKey, (list) =>
        list?.filter((item) => item.id !== commentId),
      );
    },
    onError: (error) => {
      toast.error(t('comments.deleteFailed'));
      if (error instanceof ApiRequestError && error.status === 404)
        void queryClient.invalidateQueries({ queryKey: listKey });
    },
  });
}
