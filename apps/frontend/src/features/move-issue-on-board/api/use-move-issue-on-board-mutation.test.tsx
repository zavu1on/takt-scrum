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

function setup(issueStatus: 'todo' | 'done' = 'todo') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const issue = makeBoardIssue({ key: 'TKT-1', status: issueStatus });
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
  return { queryClient, result, statuses };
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

  it('puts the old status back and shows the failure toast when the server fails', async () => {
    server.use(issueMoveOnBoardFails(500));
    const { result, statuses } = setup();

    await act(() =>
      result.current.mutateAsync({ issueKey: 'TKT-1', status: 'done' }).catch(() => undefined),
    );

    expect(toast.error).toHaveBeenCalledWith('Не удалось переместить задачу');
    expect(statuses()).toEqual(['TKT-1:todo', 'TKT-2:todo']);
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
