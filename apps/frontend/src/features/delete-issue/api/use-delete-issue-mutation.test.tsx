import type { BacklogResponse } from '@takt/contracts';
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { boardQuery, issueKeys } from '@/entities/issue';
import { notificationsQuery } from '@/entities/notification';
import { watchHomeQueries } from '@/test/home';
import {
  deletionFails,
  issueIsDeleted,
  makeIssue,
  makeSprint,
  makeSprintSection,
} from '@/test/issues';
import { watchSprintPulse } from '@/test/pulse';
import { server } from '@/test/server';
import { useDeleteIssueMutation } from './use-delete-issue-mutation';

describe('useDeleteIssueMutation with a sprint section in the cache', () => {
  it('removes the row from the backlog and leaves the sprint section as it was', async () => {
    server.use(issueIsDeleted());
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const key = issueKeys.backlog('org-1', 'TKT');
    const doomed = makeIssue();
    const planned = makeSprintSection(makeSprint(), [makeIssue()]);
    queryClient.setQueryData<BacklogResponse>(key, {
      sections: [planned, { kind: 'backlog', issues: [doomed] }],
      velocity: null,
      velocitySprints: 0,
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useDeleteIssueMutation('org-1', 'TKT', doomed.key), {
      wrapper,
    });

    await act(() => result.current.mutateAsync());

    await waitFor(() => {
      const [sprint, backlog] = queryClient.getQueryData<BacklogResponse>(key)?.sections ?? [];
      expect(sprint).toEqual(planned);
      expect(backlog?.issues).toEqual([]);
    });
  });
});

describe('useDeleteIssueMutation with the board in the cache', () => {
  it('reads the board again after the issue is deleted', async () => {
    let boardRequests = 0;
    server.use(
      issueIsDeleted(),
      http.get('*/api/organizations/:orgId/projects/:key/board', () => {
        boardRequests += 1;
        return HttpResponse.json({ sprint: null, issues: [] });
      }),
    );
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    await queryClient.prefetchQuery(boardQuery('org-1', 'TKT'));
    const unsubscribe = new QueryObserver(queryClient, boardQuery('org-1', 'TKT')).subscribe(
      () => undefined,
    );
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useDeleteIssueMutation('org-1', 'TKT', 'TKT-1'), {
      wrapper,
    });
    // Subscribing reads the stale board once more, so the count is taken after it settles.
    await waitFor(() => expect(boardRequests).toBe(2));

    await act(() => result.current.mutateAsync());

    await waitFor(() => expect(boardRequests).toBe(3));
    unsubscribe();
  });
});

describe('useDeleteIssueMutation and the home', () => {
  it.each([
    ['the issue is deleted', issueIsDeleted()],
    ['the issue is already gone', deletionFails(404, 'ISSUE_NOT_FOUND')],
  ])('reads my issues and the active sprints again when %s', async (_when, answer) => {
    server.use(answer);
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useDeleteIssueMutation('org-1', 'TKT', 'TKT-1'), {
      wrapper,
    });
    const reads = await watchHomeQueries(queryClient);

    await act(() => result.current.mutateAsync().catch(() => undefined));

    await waitFor(() => expect(reads).toEqual({ myIssues: 2, activeSprints: 2 }));
  });
});

describe('useDeleteIssueMutation and the notifications', () => {
  it.each([
    ['the issue is deleted', issueIsDeleted()],
    ['the issue is already gone', deletionFails(404, 'ISSUE_NOT_FOUND')],
  ])('reads the notifications again when %s', async (_when, answer) => {
    let reads = 0;
    server.use(
      answer,
      http.get('*/api/organizations/:orgId/notifications', () => {
        reads += 1;
        return HttpResponse.json({ notifications: [], unreadCount: 0 });
      }),
    );
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const unsubscribe = new QueryObserver(queryClient, notificationsQuery('org-1')).subscribe(
      () => undefined,
    );
    await waitFor(() => expect(reads).toBe(1));
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useDeleteIssueMutation('org-1', 'TKT', 'TKT-1'), {
      wrapper,
    });

    await act(() => result.current.mutateAsync().catch(() => undefined));

    await waitFor(() => expect(reads).toBe(2));
    unsubscribe();
  });
});

describe('useDeleteIssueMutation and the Pulse', () => {
  it.each([
    ['the issue is deleted', issueIsDeleted()],
    ['the issue is already gone', deletionFails(404, 'ISSUE_NOT_FOUND')],
  ])('reads the Pulse again when %s', async (_when, answer) => {
    server.use(answer);
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useDeleteIssueMutation('org-1', 'TKT', 'TKT-1'), {
      wrapper,
    });
    const pulse = await watchSprintPulse(queryClient);

    await act(() => result.current.mutateAsync().catch(() => undefined));

    await waitFor(() => expect(pulse.reads).toBe(2));
  });
});
