import { type BacklogResponse } from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { issueKeys, moveIssueToSection } from '@/entities/issue';
import { issueHistoryKeys } from '@/entities/issue-history';
import { projectKeys } from '@/entities/project';
import { pulseKeys } from '@/entities/pulse';
import { sprintKeys } from '@/entities/sprint';
import { ApiRequestError, apiFetch } from '@/shared/api/http';

interface RankIssueVariables {
  issueId: string;
  /** The planned sprint to put the issue in, or null for the backlog section. */
  sprintId: string | null;
  afterIssueId: string | null;
}

function withMovedIssue(backlog: BacklogResponse | undefined, variables: RankIssueVariables) {
  return backlog && moveIssueToSection(backlog, variables);
}

/** Finds the issue in any section, with the id of the sprint it stands in (null for the backlog). */
function locate(backlog: BacklogResponse | undefined, issueId: string) {
  for (const section of backlog?.sections ?? []) {
    const issue = section.issues.find(({ id }) => id === issueId);
    if (issue) return { issue, sprintId: section.kind === 'sprint' ? section.sprint.id : null };
  }
  return undefined;
}

/**
 * Sends `PUT /api/organizations/:orgId/projects/:key/issues/:issueId/backlog-position`. The new
 * order is written to the cached backlog at once and rolled back when the request fails. The
 * requests of one backlog go one after another, in the order of the calls.
 * A move into another section shows another toast and refetches the card of the issue and the Pulse.
 */
export function useRankIssueMutation(organizationId: string, projectKey: string) {
  const { t } = useTranslation('backlog');
  const queryClient = useQueryClient();
  const backlogKey = issueKeys.backlog(organizationId, projectKey);
  const mutationKey = ['issues', organizationId, 'rank', projectKey] as const;
  return useMutation<
    void,
    Error,
    RankIssueVariables,
    { snapshot: BacklogResponse | undefined; changesSection: boolean; issueKey?: string }
  >({
    mutationKey,
    scope: { id: mutationKey.join('/') },
    mutationFn: ({ issueId, sprintId, afterIssueId }) =>
      apiFetch(
        `/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/issues/${issueId}/backlog-position`,
        { method: 'PUT', body: { sprintId, afterIssueId }, schema: z.void() },
      ),
    onMutate: async (variables) => {
      // The new order goes to the cache before the first await, so a press that follows at once
      // reads it. Cancelling a fetch can restore older data, so the move is applied again after.
      const snapshot = queryClient.getQueryData<BacklogResponse>(backlogKey);
      queryClient.setQueryData<BacklogResponse>(backlogKey, (backlog) =>
        withMovedIssue(backlog, variables),
      );
      await queryClient.cancelQueries({ queryKey: backlogKey });
      queryClient.setQueryData<BacklogResponse>(backlogKey, (backlog) =>
        withMovedIssue(backlog, variables),
      );
      const from = locate(snapshot, variables.issueId);
      return {
        snapshot,
        changesSection: from !== undefined && from.sprintId !== variables.sprintId,
        issueKey: from?.issue.key,
      };
    },
    onError: (error, _variables, context) => {
      if (context?.snapshot) queryClient.setQueryData(backlogKey, context.snapshot);
      toast.error(t(context?.changesSection ? 'move.failed' : 'rank.failed'));
      // The role could have changed, so the cached permissions of the project are stale.
      if (error instanceof ApiRequestError && error.apiError.code === 'FORBIDDEN_PROJECT_ROLE') {
        void queryClient.invalidateQueries({
          queryKey: projectKeys.detail(organizationId, projectKey),
        });
      }
    },
    onSettled: (_data, _error, _variables, context) => {
      // The open card shows the sprint and the history of the issue, so both are loaded again after
      // a move between sections.
      if (context?.changesSection && context.issueKey) {
        void queryClient.invalidateQueries({
          queryKey: issueKeys.detail(organizationId, projectKey, context.issueKey),
        });
        void queryClient.invalidateQueries({
          queryKey: issueHistoryKeys.list(organizationId, projectKey, context.issueKey),
        });
        // Only a move into or out of a sprint changes the Pulse.
        void queryClient.invalidateQueries({ queryKey: pulseKeys.all(organizationId) });
      }
      // This mutation is still counted. A refetch while other moves are queued would show the
      // order of the server without them.
      if (queryClient.isMutating({ mutationKey }) <= 1) {
        return Promise.all([
          queryClient.invalidateQueries({ queryKey: backlogKey }),
          queryClient.invalidateQueries({ queryKey: issueKeys.mine(organizationId) }),
          queryClient.invalidateQueries({ queryKey: sprintKeys.active(organizationId) }),
        ]);
      }
    },
  });
}
