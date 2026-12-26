import type { BacklogResponse } from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { issueCardSchema, issueKeys, type IssueCard } from '@/entities/issue';
import { issueHistoryKeys } from '@/entities/issue-history';
import { projectKeys } from '@/entities/project';
import { pulseKeys } from '@/entities/pulse';
import { sprintKeys } from '@/entities/sprint';
import { ApiRequestError, apiFetch } from '@/shared/api/http';
import type { UpdateIssueBody } from '../model/update-issue-body';

interface UpdateIssueVariables {
  /** The fields to send. Only these go to the server. */
  changes: UpdateIssueBody;
  /**
   * What the card shows while the request runs, for the fields whose full value the body does
   * not carry: the assignee, the epic and the labels.
   */
  preview?: Partial<IssueCard>;
}

interface UpdateIssueContext {
  card: IssueCard | undefined;
  backlog: BacklogResponse | undefined;
}

/** The fields of the body that the card and the row of the backlog show as they are sent. */
function shownFields({ changes, preview }: UpdateIssueVariables): Partial<IssueCard> {
  const { assigneeId: _assignee, epicId: _epic, labelIds: _labels, ...scalars } = changes;
  const defined = Object.fromEntries(Object.entries(scalars).filter(([, v]) => v !== undefined));
  return { ...defined, ...preview };
}

function withRow(backlog: BacklogResponse | undefined, key: string, fields: Partial<IssueCard>) {
  if (!backlog) return backlog;
  const { type, title, status, priority, storyPoints } = fields;
  const row = Object.fromEntries(
    Object.entries({ type, title, status, priority, storyPoints }).filter(
      ([, v]) => v !== undefined,
    ),
  );
  return {
    ...backlog,
    sections: backlog.sections.map((section) => ({
      ...section,
      issues: section.issues.map((issue) => (issue.key === key ? { ...issue, ...row } : issue)),
    })),
  };
}

/** The text of the toast for a failed save: the epic rules have their own, the rest share one. */
function failureKey(error: Error) {
  const code = error instanceof ApiRequestError ? error.apiError.code : undefined;
  if (code === 'EPIC_CANNOT_BE_ESTIMATED') return 'save.epicCannotBeEstimated';
  if (code === 'EPIC_CANNOT_BE_IN_SPRINT') return 'save.epicCannotBeInSprint';
  if (code === 'EPIC_HAS_CHILDREN') return 'save.epicHasChildren';
  return 'save.failed';
}

/**
 * Sends `PATCH /api/organizations/:orgId/projects/:key/issues/:issueKey` with the changed field
 * only. The card and the row of the backlog show the change at once and go back when the request
 * fails. The requests for one issue go one after another, in the order of the calls.
 */
export function useUpdateIssueMutation(
  organizationId: string,
  projectKey: string,
  issueKey: string,
) {
  const { t } = useTranslation('issue');
  const queryClient = useQueryClient();
  const detailKey = issueKeys.detail(organizationId, projectKey, issueKey);
  const backlogKey = issueKeys.backlog(organizationId, projectKey);
  const boardKey = issueKeys.board(organizationId, projectKey);
  const mutationKey = ['issues', organizationId, 'update', projectKey, issueKey] as const;

  function showChange(variables: UpdateIssueVariables) {
    const fields = shownFields(variables);
    queryClient.setQueryData<IssueCard>(detailKey, (card) => card && { ...card, ...fields });
    queryClient.setQueryData<BacklogResponse>(backlogKey, (backlog) =>
      withRow(backlog, issueKey, fields),
    );
  }

  return useMutation<IssueCard, Error, UpdateIssueVariables, UpdateIssueContext>({
    mutationKey,
    scope: { id: mutationKey.join('/') },
    mutationFn: async ({ changes }) => {
      const path = `/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/issues/${encodeURIComponent(issueKey)}`;
      const card: unknown = await apiFetch(path, {
        method: 'PATCH',
        body: changes,
        schema: issueCardSchema,
      });
      return card as IssueCard;
    },
    onMutate: async (variables) => {
      // The change goes to the cache before the first await, so a press that follows at once
      // reads it. Cancelling a fetch can restore older data, so the change is applied again after.
      const context = {
        card: queryClient.getQueryData<IssueCard>(detailKey),
        backlog: queryClient.getQueryData<BacklogResponse>(backlogKey),
      };
      showChange(variables);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: detailKey }),
        queryClient.cancelQueries({ queryKey: backlogKey }),
      ]);
      showChange(variables);
      return context;
    },
    onSuccess: (card) => {
      // The server writes the entry of the history, so the open tab reads it again.
      void queryClient.invalidateQueries({
        queryKey: issueHistoryKeys.list(organizationId, projectKey, issueKey),
      });
      // The answer of an earlier request would hide the change of a later one.
      if (queryClient.isMutating({ mutationKey }) <= 1) queryClient.setQueryData(detailKey, card);
    },
    onError: (error, _variables, context) => {
      if (context?.card) queryClient.setQueryData(detailKey, context.card);
      if (context?.backlog) queryClient.setQueryData(backlogKey, context.backlog);
      toast.error(t(failureKey(error)));
      if (!(error instanceof ApiRequestError)) return;
      // The role could have changed, so the cached permissions of the project are stale.
      if (error.status === 403) {
        void queryClient.invalidateQueries({
          queryKey: projectKeys.detail(organizationId, projectKey),
        });
      }
      if (error.status === 404) void queryClient.invalidateQueries({ queryKey: detailKey });
    },
    onSettled: (_card, error) => {
      if (queryClient.isMutating({ mutationKey }) <= 1) {
        // Not awaited: the next save of the queue must not wait for the Pulse.
        void queryClient.invalidateQueries({ queryKey: pulseKeys.all(organizationId) });
        // A rollback restores a snapshot that may hold the value of an earlier failed save, so
        // after a failure the last save of the scope reads the card from the server again.
        return Promise.all([
          queryClient.invalidateQueries({ queryKey: backlogKey }),
          queryClient.invalidateQueries({ queryKey: boardKey }),
          queryClient.invalidateQueries({ queryKey: issueKeys.mine(organizationId) }),
          queryClient.invalidateQueries({ queryKey: sprintKeys.active(organizationId) }),
          error ? queryClient.invalidateQueries({ queryKey: detailKey }) : undefined,
        ]);
      }
    },
  });
}
