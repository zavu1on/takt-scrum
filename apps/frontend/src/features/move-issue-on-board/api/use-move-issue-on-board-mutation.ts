import type { BoardIssue, BoardResponse, BoardStatus, IssueStatus } from '@takt/contracts';
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { issueKeys } from '@/entities/issue';
import { issueHistoryKeys } from '@/entities/issue-history';
import { projectKeys } from '@/entities/project';
import { pulseKeys } from '@/entities/pulse';
import { sprintKeys } from '@/entities/sprint';
import { ApiRequestError, apiFetch } from '@/shared/api/http';

interface MoveIssueOnBoardVariables {
  /** The key of the issue, like `TKT-12`. */
  issueKey: string;
  /** The status of the target column. */
  status: BoardStatus;
}

function withStatus(board: BoardResponse | undefined, issueKey: string, status: IssueStatus) {
  return (
    board && {
      ...board,
      issues: board.issues.map((issue) =>
        // A new status starts the count of the quiet days again, so the mark goes away at once.
        issue.key === issueKey && issue.status !== status
          ? { ...issue, status, aging: null }
          : issue,
      ),
    }
  );
}

type ServerState = Pick<BoardIssue, 'status' | 'aging'>;

function withState(board: BoardResponse | undefined, issueKey: string, state: ServerState) {
  return (
    board && {
      ...board,
      issues: board.issues.map((issue) =>
        issue.key === issueKey ? { ...issue, ...state } : issue,
      ),
    }
  );
}

// The last state of each moving issue that the server is known to have. It lives with the client,
// not with the hook, because the queued moves of a board go on after the board is closed.
const serverStatesByClient = new WeakMap<QueryClient, Map<string, ServerState>>();

function serverStatesOf(queryClient: QueryClient) {
  const states = serverStatesByClient.get(queryClient) ?? new Map<string, ServerState>();
  serverStatesByClient.set(queryClient, states);
  return states;
}

/**
 * Sends `PUT /api/organizations/:orgId/projects/:key/issues/:issueKey/board-status`. The cached
 * board shows the new status at once, and the card takes its place by the order of the sprint,
 * because the columns filter one list. The moves of one board go one after another, in the order
 * of the calls. When a request fails, only its issue goes back, to the last status and aging
 * mark the server is known to have. It stays where it is while a later move of the same issue waits in the queue.
 */
export function useMoveIssueOnBoardMutation(organizationId: string, projectKey: string) {
  const { t } = useTranslation('board');
  const queryClient = useQueryClient();
  const boardKey = issueKeys.board(organizationId, projectKey);
  const mutationKey = ['issues', organizationId, 'board-move', projectKey] as const;
  // A write of this hook is not a read of the server, so `dataUpdatedAt` keeps the time of the last
  // read. The board page reads it to notice that a new day has begun.
  const writeBoard = (update: (board: BoardResponse | undefined) => BoardResponse | undefined) =>
    queryClient.setQueryData<BoardResponse>(boardKey, update, {
      updatedAt: queryClient.getQueryState(boardKey)?.dataUpdatedAt,
    });
  const stateId = (issueKey: string) => `${mutationKey.join('/')}/${issueKey}`;
  // Counts the current move too: it is pending until its callbacks have run.
  const pendingMovesOf = (issueKey: string) =>
    queryClient.isMutating({
      mutationKey,
      predicate: ({ state }) =>
        (state.variables as MoveIssueOnBoardVariables).issueKey === issueKey,
    });
  return useMutation<void, Error, MoveIssueOnBoardVariables>({
    mutationKey,
    scope: { id: mutationKey.join('/') },
    mutationFn: ({ issueKey, status }) =>
      apiFetch(
        `/organizations/${organizationId}/projects/${encodeURIComponent(projectKey)}/issues/${encodeURIComponent(issueKey)}/board-status`,
        { method: 'PUT', body: { status }, schema: z.void() },
      ),
    onMutate: async ({ issueKey, status }) => {
      // The status goes to the cache before the first await, so a press that follows at once
      // reads it. Cancelling a fetch can restore older data, so the move is applied again after.
      const current = queryClient
        .getQueryData<BoardResponse>(boardKey)
        ?.issues.find((issue) => issue.key === issueKey);
      // With an earlier move of the issue still pending, the cache holds its unconfirmed state.
      if (current && pendingMovesOf(issueKey) === 1) {
        const { status: knownStatus, aging } = current;
        serverStatesOf(queryClient).set(stateId(issueKey), { status: knownStatus, aging });
      }
      const apply = () => writeBoard((board) => withStatus(board, issueKey, status));
      apply();
      await queryClient.cancelQueries({ queryKey: boardKey });
      apply();
    },
    onSuccess: (_data, { issueKey, status }) => {
      serverStatesOf(queryClient).set(stateId(issueKey), { status, aging: null });
      // The server writes the entry of the history, and the open card shows the status.
      void queryClient.invalidateQueries({
        queryKey: issueKeys.detail(organizationId, projectKey, issueKey),
      });
      void queryClient.invalidateQueries({
        queryKey: issueHistoryKeys.list(organizationId, projectKey, issueKey),
      });
    },
    onError: (error, { issueKey }) => {
      const known = serverStatesOf(queryClient).get(stateId(issueKey));
      if (known && pendingMovesOf(issueKey) === 1) {
        writeBoard((board) => withState(board, issueKey, known));
      }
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
        // Not awaited: the next move of the queue must not wait for the Pulse.
        void queryClient.invalidateQueries({ queryKey: pulseKeys.all(organizationId) });
        return Promise.all([
          queryClient.invalidateQueries({ queryKey: boardKey }),
          queryClient.invalidateQueries({ queryKey: issueKeys.mine(organizationId) }),
          queryClient.invalidateQueries({ queryKey: sprintKeys.active(organizationId) }),
        ]);
      }
    },
  });
}
