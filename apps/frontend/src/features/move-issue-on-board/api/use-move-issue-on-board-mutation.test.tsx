import type { BoardResponse } from '@takt/contracts';
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { describe, expect, it, vi } from 'vitest';
import { boardQuery, issueDetailQuery, issueKeys } from '@/entities/issue';
import { issueHistoryQuery } from '@/entities/issue-history';
import { makeHistoryEntry } from '@/test/history';
import { watchHomeQueries } from '@/test/home';
import {
  boardIs,
  issueIsMovedOnBoard,
  issueMoveOnBoardFails,
  makeBoardIssue,
  makeIssueDetail,
} from '@/test/issues';
import { server } from '@/test/server';
import { useMoveIssueOnBoardMutation } from './use-move-issue-on-board-mutation';

vi.mock('sonner', () => ({ toast: { error: vi.fn<(message: string) => void>() } }));

const AGING = { days: 5, level: 'high' } as const;

function setup(issueStatus: 'todo' | 'done' = 'todo') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const issue = makeBoardIssue({ key: 'TKT-1', status: issueStatus, aging: AGING });
  const other = makeBoardIssue({ key: 'TKT-2', status: 'todo' });
  const board = { sprint: null, issues: [issue, other] } as unknown as BoardResponse;
  queryClient.setQueryData(issueKeys.board('org-1', 'TKT'), board);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useMoveIssueOnBoardMutation('org-1', 'TKT'), { wrapper });
  const statuses = () =>
    queryClient
      .getQueryData<BoardResponse>(issueKeys.board('org-1', 'TKT'))
      ?.issues.map(({ key, status }) => `${key}:${status}`);
  const agingOfFirst = () =>
    queryClient.getQueryData<BoardResponse>(issueKeys.board('org-1', 'TKT'))?.issues[0]?.aging;
  return { queryClient, result, statuses, agingOfFirst };
}

describe('useMoveIssueOnBoardMutation', () => {
  it('sends the status of the column and shows it in the cached board before the answer', async () => {
    let body: unknown;
    let issueRef: string | undefined;
    server.use(
      http.put(
        '*/api/organizations/:orgId/projects/:key/issues/:issueRef/board-status',
        async ({ request, params }) => {
          body = await request.json();
          issueRef = String(params.issueRef);
          await new Promise(() => {});
        },
      ),
    );
    const { result, statuses } = setup();

    act(() => result.current.mutate({ issueKey: 'TKT-1', status: 'in_progress' }));

    await waitFor(() => expect(statuses()).toEqual(['TKT-1:in_progress', 'TKT-2:todo']));
    await waitFor(() => expect(body).toEqual({ status: 'in_progress' }));
    expect(issueRef).toBe('TKT-1');
  });

  it('drops the aging mark of the moved card before the answer', async () => {
    server.use(
      http.put(
        '*/api/organizations/:orgId/projects/:key/issues/:issueRef/board-status',
        () => new Promise<never>(() => {}),
      ),
    );
    const { result, agingOfFirst } = setup();

    act(() => result.current.mutate({ issueKey: 'TKT-1', status: 'review' }));

    await waitFor(() => expect(agingOfFirst()).toBeNull());
  });

  it('puts the old status back and shows the failure toast when the server fails', async () => {
    server.use(issueMoveOnBoardFails(500));
    const { result, statuses } = setup();

    await act(() =>
      result.current.mutateAsync({ issueKey: 'TKT-1', status: 'done' }).catch(() => undefined),
    );

    expect(toast.error).toHaveBeenCalledWith('Не удалось переместить задачу');
    expect(statuses()).toEqual(['TKT-1:todo', 'TKT-2:todo']);
  });

  it('puts the aging mark back when the server fails', async () => {
    server.use(issueMoveOnBoardFails(500));
    const { result, agingOfFirst } = setup();

    await act(() =>
      result.current.mutateAsync({ issueKey: 'TKT-1', status: 'review' }).catch(() => undefined),
    );

    expect(agingOfFirst()).toEqual({ days: 5, level: 'high' });
  });

  it('shows the issue is gone and reads the board again on ISSUE_NOT_ON_BOARD', async () => {
    let reads = 0;
    server.use(
      issueMoveOnBoardFails(409, 'ISSUE_NOT_ON_BOARD'),
      boardIs([makeBoardIssue({ key: 'TKT-2' })], () => (reads += 1)),
    );
    const { queryClient, result } = setup();
    const observer = new QueryObserver(queryClient, boardQuery('org-1', 'TKT'));
    const unsubscribe = observer.subscribe(() => undefined);
    await waitFor(() => expect(reads).toBe(1));

    await act(() =>
      result.current
        .mutateAsync({ issueKey: 'TKT-1', status: 'in_progress' })
        .catch(() => undefined),
    );

    expect(toast.error).toHaveBeenCalledWith('Задача больше не в активном спринте');
    await waitFor(() => expect(reads).toBe(2));
    await waitFor(() =>
      expect(
        queryClient.getQueryData<BoardResponse>(issueKeys.board('org-1', 'TKT'))?.issues,
      ).toHaveLength(1),
    );
    unsubscribe();
  });

  it('reads the board, the card and the history again after 204', async () => {
    let boardReads = 0;
    let cardReads = 0;
    let historyReads = 0;
    const detail = makeIssueDetail({ key: 'TKT-1' });
    server.use(
      issueIsMovedOnBoard(),
      boardIs([makeBoardIssue({ key: 'TKT-1' })], () => (boardReads += 1)),
      http.get('*/api/organizations/:orgId/projects/:key/issues/:issueRef', () => {
        cardReads += 1;
        return HttpResponse.json(detail);
      }),
      http.get('*/api/organizations/:orgId/projects/:key/issues/:issueRef/history', () => {
        historyReads += 1;
        return HttpResponse.json([makeHistoryEntry()]);
      }),
    );
    const { queryClient, result } = setup();
    const observers = [
      new QueryObserver(queryClient, boardQuery('org-1', 'TKT')),
      new QueryObserver(queryClient, issueDetailQuery('org-1', 'TKT', 'TKT-1')),
      new QueryObserver(queryClient, issueHistoryQuery('org-1', 'TKT', 'TKT-1')),
    ].map((observer) => observer.subscribe(() => undefined));
    await waitFor(() => expect([boardReads, cardReads, historyReads]).toEqual([1, 1, 1]));

    await act(() => result.current.mutateAsync({ issueKey: 'TKT-1', status: 'review' }));

    await waitFor(() => expect([boardReads, cardReads, historyReads]).toEqual([2, 2, 2]));
    observers.forEach((unsubscribe) => unsubscribe());
  });
});

describe('useMoveIssueOnBoardMutation and the home', () => {
  it('reads my issues and the active sprints again after a move', async () => {
    server.use(issueIsMovedOnBoard());
    const { queryClient, result } = setup();
    const reads = await watchHomeQueries(queryClient);

    await act(() => result.current.mutateAsync({ issueKey: 'TKT-1', status: 'done' }));

    await waitFor(() => expect(reads).toEqual({ myIssues: 2, activeSprints: 2 }));
  });
});

/** Answers each move only when the test says so, in the order the requests arrive. */
function movesAnswerOnDemand() {
  const answers: Array<(status: 204 | 500) => void> = [];
  server.use(
    http.put('*/api/organizations/:orgId/projects/:key/issues/:issueRef/board-status', async () => {
      const status = await new Promise<204 | 500>((resolve) => answers.push(resolve));
      return status === 204
        ? new HttpResponse(null, { status })
        : HttpResponse.json({ statusCode: status, error: 'Error', message: 'Failed' }, { status });
    }),
    // The board cannot be read again, so only the rollback decides what the user sees.
    http.get('*/api/organizations/:orgId/projects/:key/board', () =>
      HttpResponse.json({ statusCode: 500, error: 'Error', message: 'Failed' }, { status: 500 }),
    ),
  );
  /** Waits for the request with the given number, counting from 1, and answers it. */
  return async (number: number, status: 204 | 500) => {
    await waitFor(() => expect(answers).toHaveLength(number));
    await act(async () => answers[number - 1]!(status));
  };
}

describe('useMoveIssueOnBoardMutation with queued moves', () => {
  function queue(...moves: Array<[issueKey: string, status: 'in_progress' | 'review' | 'done']>) {
    const board = setup();
    const observer = new QueryObserver(board.queryClient, boardQuery('org-1', 'TKT'));
    observer.subscribe(() => undefined);
    for (const [issueKey, status] of moves) {
      act(() => board.result.current.mutate({ issueKey, status }));
    }
    const settled = () => waitFor(() => expect(board.queryClient.isMutating()).toBe(0));
    return { ...board, settled };
  }

  it('keeps the move of another issue when the first one fails', async () => {
    const answer = movesAnswerOnDemand();
    const { statuses } = queue(['TKT-1', 'done'], ['TKT-2', 'review']);
    await waitFor(() => expect(statuses()).toEqual(['TKT-1:done', 'TKT-2:review']));

    await answer(1, 500);

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await waitFor(() => expect(statuses()).toEqual(['TKT-1:todo', 'TKT-2:review']));
  });

  it('leaves the issue at its later status while that move is queued', async () => {
    const answer = movesAnswerOnDemand();
    const { statuses, settled } = queue(['TKT-1', 'in_progress'], ['TKT-1', 'review']);

    await answer(1, 500);
    // The second request starts only after the failure of the first one is handled.
    await answer(2, 204);

    await settled();
    expect(statuses()).toEqual(['TKT-1:review', 'TKT-2:todo']);
  });

  it('does not show the old status between a failure and the queued move of the same issue', async () => {
    const answer = movesAnswerOnDemand();
    const { queryClient, statuses } = queue(['TKT-1', 'in_progress'], ['TKT-1', 'review']);
    const seen: string[] = [];
    queryClient.getQueryCache().subscribe(() => seen.push(statuses()![0]!));

    await answer(1, 500);
    await waitFor(() => expect(toast.error).toHaveBeenCalled());

    expect(seen).not.toContain('TKT-1:todo');
  });

  it('returns to the status of the server when both moves and the next read fail', async () => {
    const answer = movesAnswerOnDemand();
    const { statuses, settled } = queue(['TKT-1', 'in_progress'], ['TKT-1', 'review']);

    await answer(1, 500);
    await answer(2, 500);

    await settled();
    expect(statuses()).toEqual(['TKT-1:todo', 'TKT-2:todo']);
  });

  it('returns to the status of an earlier move that the server has taken', async () => {
    const answer = movesAnswerOnDemand();
    const { statuses, settled, agingOfFirst } = queue(
      ['TKT-1', 'in_progress'],
      ['TKT-1', 'review'],
    );

    await answer(1, 204);
    await answer(2, 500);

    await settled();
    expect(statuses()).toEqual(['TKT-1:in_progress', 'TKT-2:todo']);
    // The server took the first move, so the count of the quiet days started again.
    expect(agingOfFirst()).toBeNull();
  });
});
