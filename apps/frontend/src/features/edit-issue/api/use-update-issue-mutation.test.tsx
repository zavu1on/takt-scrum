import type { BacklogResponse } from '@takt/contracts';
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { boardQuery, issueKeys } from '@/entities/issue';
import {
  issueDetailIs,
  issueUpdates,
  makeIssue,
  makeIssueDetail,
  makeSprint,
  makeSprintSection,
} from '@/test/issues';
import { watchSprintPulse } from '@/test/pulse';
import { server } from '@/test/server';
import { useUpdateIssueMutation } from './use-update-issue-mutation';

describe('useUpdateIssueMutation with a sprint section in the cache', () => {
  it('changes the row of the backlog and leaves the sprint section as it was', async () => {
    const inBacklog = makeIssue({ title: 'Старое' });
    const detail = makeIssueDetail({ ...inBacklog });
    server.use(issueUpdates(detail), issueDetailIs(detail));
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const key = issueKeys.backlog('org-1', 'TKT');
    const planned = makeSprintSection(makeSprint(), [makeIssue({ title: 'В спринте' })]);
    queryClient.setQueryData<BacklogResponse>(key, {
      sections: [planned, { kind: 'backlog', issues: [inBacklog] }],
      velocity: null,
      velocitySprints: 0,
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useUpdateIssueMutation('org-1', 'TKT', inBacklog.key), {
      wrapper,
    });

    await act(() => result.current.mutateAsync({ changes: { title: 'Новое' } }));

    await waitFor(() => {
      const [sprint, backlog] = queryClient.getQueryData<BacklogResponse>(key)?.sections ?? [];
      expect(sprint).toEqual(planned);
      expect(backlog?.issues.map(({ title }) => title)).toEqual(['Новое']);
    });
  });
});

describe('useUpdateIssueMutation with the board in the cache', () => {
  it('reads the board again after the status changes', async () => {
    const issue = makeIssue({ status: 'todo' });
    const detail = makeIssueDetail({ ...issue });
    let boardRequests = 0;
    server.use(
      issueUpdates(detail),
      issueDetailIs(detail),
      http.get('*/api/organizations/:orgId/projects/:key/board', () => {
        boardRequests += 1;
        return HttpResponse.json({ sprint: null, issues: [] });
      }),
    );
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    await queryClient.prefetchQuery(boardQuery('org-1', 'TKT'));
    const observer = new QueryObserver(queryClient, boardQuery('org-1', 'TKT'));
    const unsubscribe = observer.subscribe(() => undefined);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useUpdateIssueMutation('org-1', 'TKT', issue.key), {
      wrapper,
    });
    // Subscribing reads the stale board once more, so the count is taken after it settles.
    await waitFor(() => expect(boardRequests).toBe(2));

    await act(() => result.current.mutateAsync({ changes: { status: 'review' } }));

    await waitFor(() => expect(boardRequests).toBe(3));
    unsubscribe();
  });
});

describe('useUpdateIssueMutation and the Pulse', () => {
  it('reads the Pulse again after an edit', async () => {
    const detail = makeIssueDetail({ key: 'TKT-1' });
    server.use(issueUpdates(detail));
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useUpdateIssueMutation('org-1', 'TKT', 'TKT-1'), {
      wrapper,
    });
    const pulse = await watchSprintPulse(queryClient);

    await act(() => result.current.mutateAsync({ changes: { storyPoints: 8 } }));

    await waitFor(() => expect(pulse.reads).toBe(2));
  });
});
