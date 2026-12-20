import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { issueCardSchema, type IssueCard } from '@/entities/issue';
import { apiFetch } from '@/shared/api/http';
import { blockerPath, useIssueBlockerCache } from './use-block-issue-mutation';

/** Sends `DELETE .../issues/:issueKey/blocker`. A failure shows a toast. */
export function useUnblockIssueMutation(
  organizationId: string,
  projectKey: string,
  issueKey: string,
) {
  const { t } = useTranslation('issue');
  const store = useIssueBlockerCache(organizationId, projectKey, issueKey);
  return useMutation<IssueCard, Error, void>({
    mutationFn: async () => {
      const card: unknown = await apiFetch(blockerPath(organizationId, projectKey, issueKey), {
        method: 'DELETE',
        schema: issueCardSchema,
      });
      return card as IssueCard;
    },
    onSuccess: store,
    onError: () => toast.error(t('blocker.unblockFailed')),
  });
}
