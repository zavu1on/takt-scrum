import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { JSONContent } from '@tiptap/react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { commentKeys, commentSchema, commentsPath, type IssueComment } from '@/entities/comment';
import { ApiRequestError, apiFetch } from '@/shared/api/http';

/**
 * Sends `PATCH .../comments/:commentId`. The answer replaces the comment in the cached list. A
 * failure shows a toast, and a `404` reads the list again, because the comment is gone.
 */
export function useEditCommentMutation(
  organizationId: string,
  projectKey: string,
  issueKey: string,
  commentId: string,
) {
  const { t } = useTranslation('issue');
  const queryClient = useQueryClient();
  const listKey = commentKeys.list(organizationId, projectKey, issueKey);

  return useMutation<IssueComment, Error, JSONContent>({
    mutationFn: async (body) => {
      const comment: unknown = await apiFetch(
        commentsPath(organizationId, projectKey, issueKey, commentId),
        { method: 'PATCH', body: { body }, schema: commentSchema },
      );
      return comment as IssueComment;
    },
    onSuccess: (comment) => {
      queryClient.setQueryData<IssueComment[]>(listKey, (list) =>
        list?.map((item) => (item.id === comment.id ? comment : item)),
      );
    },
    onError: (error) => {
      toast.error(t('save.failed'));
      if (error instanceof ApiRequestError && error.status === 404)
        void queryClient.invalidateQueries({ queryKey: listKey });
    },
  });
}
