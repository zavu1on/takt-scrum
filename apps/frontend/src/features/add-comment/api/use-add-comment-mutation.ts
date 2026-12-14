import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { JSONContent } from '@tiptap/react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { commentKeys, commentsPath, commentSchema, type IssueComment } from '@/entities/comment';
import { apiFetch } from '@/shared/api/http';

/**
 * Sends `POST .../issues/:issueKey/comments`. The new comment goes to the end of the cached list
 * when the server answers, and a failure shows a toast. The send is not optimistic.
 */
export function useAddCommentMutation(
  organizationId: string,
  projectKey: string,
  issueKey: string,
) {
  const { t } = useTranslation('issue');
  const queryClient = useQueryClient();
  const listKey = commentKeys.list(organizationId, projectKey, issueKey);

  return useMutation<IssueComment, Error, JSONContent>({
    mutationFn: async (body) => {
      const comment: unknown = await apiFetch(commentsPath(organizationId, projectKey, issueKey), {
        method: 'POST',
        body: { body },
        schema: commentSchema,
      });
      return comment as IssueComment;
    },
    onSuccess: (comment) => {
      queryClient.setQueryData<IssueComment[]>(listKey, (list) =>
        list ? [...list, comment] : list,
      );
      // A list that was not loaded yet reads the new comment from the server.
      if (!queryClient.getQueryData(listKey))
        void queryClient.invalidateQueries({ queryKey: listKey });
    },
    onError: () => toast.error(t('comments.sendFailed')),
  });
}
