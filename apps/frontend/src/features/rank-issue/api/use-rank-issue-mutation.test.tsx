import type { BacklogResponse } from '@takt/contracts';
import { http } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { describe, expect, it, vi } from 'vitest';
import { issueKeys } from '@/entities/issue';
import {
  issueIsMoved,
  issueMoveFails,
  makeIssue,
  makeSprint,
  makeSprintSection,
} from '@/test/issues';
import { server } from '@/test/server';
import { useRankIssueMutation } from './use-rank-issue-mutation';

vi.mock('sonner', () => ({ toast: { error: vi.fn<(message: string) => void>() } }));

describe('useRankIssueMutation with a sprint section in the cache', () => {
  it('reorders the backlog section and leaves the sprint section as it was', async () => {
    server.use(issueIsMoved());
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const key = issueKeys.backlog('org-1', 'TKT');
    const first = makeIssue();
    const second = makeIssue();
    const planned = makeSprintSection(makeSprint(), [makeIssue()]);
    queryClient.setQueryData<BacklogResponse>(key, {
      sections: [planned, { kind: 'backlog', issues: [first, second] }],
      velocity: null,
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useRankIssueMutation('org-1', 'TKT'), { wrapper });

    await act(() =>
      result.current.mutateAsync({ issueId: first.id, sprintId: null, afterIssueId: second.id }),
    );

    await waitFor(() => {
      const [sprint, backlog] = queryClient.getQueryData<BacklogResponse>(key)?.sections ?? [];
      expect(sprint).toEqual(planned);
      expect(backlog?.issues.map(({ id }) => id)).toEqual([second.id, first.id]);
    });
  });
});

describe('useRankIssueMutation between sections', () => {
  function setup() {
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const key = issueKeys.backlog('org-1', 'TKT');
    const issue = makeIssue();
    const sprint = makeSprint();
    queryClient.setQueryData<BacklogResponse>(key, {
      sections: [makeSprintSection(sprint), { kind: 'backlog', issues: [issue] }],
      velocity: null,
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useRankIssueMutation('org-1', 'TKT'), { wrapper });
    const sections = () => queryClient.getQueryData<BacklogResponse>(key)?.sections ?? [];
    return { queryClient, issue, sprint, result, sections };
  }

  it('sends the sprint id and shows the issue in the sprint before the server answers', async () => {
    let body: unknown;
    server.use(
      http.put(
        '*/api/organizations/:orgId/projects/:key/issues/:issueId/backlog-position',
        async ({ request }) => {
          body = await request.json();
          await new Promise(() => {});
        },
      ),
    );
    const { issue, sprint, result, sections } = setup();

    act(() =>
      result.current.mutate({ issueId: issue.id, sprintId: sprint.id, afterIssueId: null }),
    );

    await waitFor(() => expect(sections()[0]?.issues.map(({ id }) => id)).toEqual([issue.id]));
    expect(sections()[1]?.issues).toEqual([]);
    await waitFor(() => expect(body).toEqual({ sprintId: sprint.id, afterIssueId: null }));
  });

  it('rolls the sections back and shows the move toast when the server fails', async () => {
    server.use(issueMoveFails(500));
    const { issue, sprint, result, sections } = setup();

    await act(() =>
      result.current
        .mutateAsync({ issueId: issue.id, sprintId: sprint.id, afterIssueId: null })
        .catch(() => undefined),
    );

    await waitFor(() => expect(sections()[1]?.issues.map(({ id }) => id)).toEqual([issue.id]));
    expect(sections()[0]?.issues).toEqual([]);
    expect(toast.error).toHaveBeenCalledWith('Не удалось переместить задачу');
  });

  it('keeps the order toast for a move inside one section', async () => {
    server.use(issueMoveFails(500));
    const { issue, result } = setup();

    await act(() =>
      result.current
        .mutateAsync({ issueId: issue.id, sprintId: null, afterIssueId: null })
        .catch(() => undefined),
    );

    expect(toast.error).toHaveBeenCalledWith('Не удалось изменить порядок');
  });

  it('refetches the card of the moved issue after the move', async () => {
    server.use(issueIsMoved());
    const { queryClient, issue, sprint, result } = setup();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await act(() =>
      result.current.mutateAsync({ issueId: issue.id, sprintId: sprint.id, afterIssueId: null }),
    );

    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: issueKeys.detail('org-1', 'TKT', issue.key),
      }),
    );
  });
});
