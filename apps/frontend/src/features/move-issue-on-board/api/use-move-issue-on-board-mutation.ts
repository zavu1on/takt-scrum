import type { BoardResponse, BoardStatus } from '@takt/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { issueKeys } from '@/entities/issue';
import { issueHistoryKeys } from '@/entities/issue-history';
import { projectKeys } from '@/entities/project';
import { ApiRequestError, apiFetch } from '@/shared/api/http';

interface MoveIssueOnBoardVariables {
  /** The key of the issue, like `TKT-12`. */
  issueKey: string;
  /** The status of the target column. */
  status: BoardStatus;
}

function withStatus(
  board: BoardResponse | undefined,
  { issueKey, status }: MoveIssueOnBoardVariables,
) {
  return (
    board && {
      ...board,
      issues: board.issues.map((issue) => (issue.key === issueKey ? { ...issue, status } : issue)),
    }
  );
}

/**
 * Sends `PUT /api/organizations/:orgId/projects/:key/issues/:issueKey/board-status`. The cached
 * board shows the new status at once, and the card takes its place by the order of the sprint,
 * because the columns filter one list. The status goes back when the request fails. The moves of
 * one board go one after another, in the order of the calls.
 */
export function useMoveIssueOnBoardMutation(organizationId: string, projectKey: string) {
  const { t } = useTranslation('board');
  const queryClient = useQueryClient();
  const boardKey = issueKeys.board(organizationId, projectKey);
  const mutationKey = ['issues', organizationId, 'board-move', projectKey] as const;
  return useMutation<
    void,
    Error,
    MoveIssueOnBoardVariables,
    { snapshot: BoardResponse | undefined }
  >({
    mutationKey,
    scope: { id: mutationKey.join('/') },
    mutationFn: ({ issueKey, status }) =>
      apiFetch(
        `/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/issues/${encodeURIComponent(issueKey)}/board-status`,
        { method: 'PUT', body: { status }, schema: z.void() },
      ),
    onMutate: async (variables) => {
      // The status goes to the cache before the first await, so a press that follows at once
      // reads it. Cancelling a fetch can restore older data, so the move is applied again after.
      const snapshot = queryClient.getQueryData<BoardResponse>(boardKey);
      queryClient.setQueryData<BoardResponse>(boardKey, (board) => withStatus(board, variables));
      await queryClient.cancelQueries({ queryKey: boardKey });
      queryClient.setQueryData<BoardResponse>(boardKey, (board) => withStatus(board, variables));
      return { snapshot };
    },
    onSuccess: (_data, { issueKey }) => {
      // The server writes the entry of the history, and the open card shows the status.
      void queryClient.invalidateQueries({
        queryKey: issueKeys.detail(organizationId, projectKey, issueKey),
      });
      void queryClient.invalidateQueries({
        queryKey: issueHistoryKeys.list(organizationId, projectKey, issueKey),
      });
    },
    onError: (error, _variables, context) => {
      if (context?.snapshot) queryClient.setQueryData(boardKey, context.snapshot);
      const notOnBoard =
        error instanceof ApiRequestError && error.apiError.code === 'ISSUE_NOT_ON_BOARD';
      toast.error(t(notOnBoard ? 'move.notOnBoard' : 'move.failed'));
      // The role could have changed, so the cached permissions of the project are stale.
      if (error instanceof ApiRequestError && error.status === 403) {
        void queryClient.invalidateQueries({
          queryKey: projectKeys.detail(organizationId, projectKey),
        });
      }
    },
    onSettled: () => {
      // This mutation is still counted. A refetch while other moves are queued would show the
      // order of the server without them.
      if (queryClient.isMutating({ mutationKey }) <= 1) {
        return queryClient.invalidateQueries({ queryKey: boardKey });
      }
    },
  });
}
