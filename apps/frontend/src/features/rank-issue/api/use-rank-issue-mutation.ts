import { type BacklogResponse } from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { issueKeys, moveIssue } from '@/entities/issue';
import { projectKeys } from '@/entities/project';
import { ApiRequestError, apiFetch } from '@/shared/api/http';

interface RankIssueVariables {
  issueId: string;
  afterIssueId: string | null;
}

function withMovedIssue(
  backlog: BacklogResponse | undefined,
  { issueId, afterIssueId }: RankIssueVariables,
) {
  if (!backlog) return backlog;
  return {
    sections: backlog.sections.map((section) =>
      section.kind === 'backlog'
        ? { ...section, issues: moveIssue(section.issues, issueId, afterIssueId) }
        : section,
    ),
  };
}

/**
 * Sends `PUT /api/organizations/:orgId/projects/:key/issues/:issueId/backlog-position`. The new
 * order is written to the cached backlog at once and rolled back when the request fails. The
 * requests of one backlog go one after another, in the order of the calls.
 */
export function useRankIssueMutation(organizationId: string, projectKey: string) {
  const { t } = useTranslation('backlog');
  const queryClient = useQueryClient();
  const backlogKey = issueKeys.backlog(organizationId, projectKey);
  const mutationKey = ['issues', organizationId, 'rank', projectKey] as const;
  return useMutation<void, Error, RankIssueVariables, { snapshot: BacklogResponse | undefined }>({
    mutationKey,
    scope: { id: mutationKey.join('/') },
    mutationFn: ({ issueId, afterIssueId }) =>
      apiFetch(
        `/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/issues/${issueId}/backlog-position`,
        { method: 'PUT', body: { afterIssueId }, schema: z.void() },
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
      return { snapshot };
    },
    onError: (error, _variables, context) => {
      if (context?.snapshot) queryClient.setQueryData(backlogKey, context.snapshot);
      toast.error(t('rank.failed'));
      // The role could have changed, so the cached permissions of the project are stale.
      if (error instanceof ApiRequestError && error.apiError.code === 'FORBIDDEN_PROJECT_ROLE') {
        void queryClient.invalidateQueries({
          queryKey: projectKeys.detail(organizationId, projectKey),
        });
      }
    },
    onSettled: () => {
      // This mutation is still counted. A refetch while other moves are queued would show the
      // order of the server without them.
      if (queryClient.isMutating({ mutationKey }) <= 1) {
        return queryClient.invalidateQueries({ queryKey: backlogKey });
      }
    },
  });
}
