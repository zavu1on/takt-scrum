import type { BlockIssueRequest } from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { issueCardSchema, issueKeys, type IssueCard } from '@/entities/issue';
import { issueHistoryKeys } from '@/entities/issue-history';
import { pulseKeys } from '@/entities/pulse';
import { sprintKeys } from '@/entities/sprint';
import { apiFetch } from '@/shared/api/http';

/** Puts the answer of the server into the card and reads the backlog, the board, the Pulse, the home and the history again. */
export function useIssueBlockerCache(organizationId: string, projectKey: string, issueKey: string) {
  const queryClient = useQueryClient();
  return (card: IssueCard) => {
    queryClient.setQueryData(issueKeys.detail(organizationId, projectKey, issueKey), card);
    void queryClient.invalidateQueries({ queryKey: issueKeys.backlog(organizationId, projectKey) });
    void queryClient.invalidateQueries({ queryKey: issueKeys.board(organizationId, projectKey) });
    void queryClient.invalidateQueries({ queryKey: issueKeys.mine(organizationId) });
    void queryClient.invalidateQueries({ queryKey: sprintKeys.active(organizationId) });
    void queryClient.invalidateQueries({ queryKey: pulseKeys.all(organizationId) });
    void queryClient.invalidateQueries({
      queryKey: issueHistoryKeys.list(organizationId, projectKey, issueKey),
    });
  };
}

export const blockerPath = (organizationId: string, projectKey: string, issueKey: string) =>
  `/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/issues/${encodeURIComponent(issueKey)}/blocker`;

/**
 * Sends `PUT .../issues/:issueKey/blocker`. The mutation is not optimistic: the form waits for the
 * answer and stays open when it fails.
 */
export function useBlockIssueMutation(
  organizationId: string,
  projectKey: string,
  issueKey: string,
) {
  const store = useIssueBlockerCache(organizationId, projectKey, issueKey);
  return useMutation<IssueCard, Error, BlockIssueRequest>({
    mutationFn: async (body) => {
      const card: unknown = await apiFetch(blockerPath(organizationId, projectKey, issueKey), {
        method: 'PUT',
        body,
        schema: issueCardSchema,
      });
      return card as IssueCard;
    },
    onSuccess: store,
  });
}
