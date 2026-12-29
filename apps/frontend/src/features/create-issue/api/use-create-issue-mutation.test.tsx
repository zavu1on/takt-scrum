import type { BacklogResponse } from '@takt/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { issueKeys } from '@/entities/issue';
import { issueIsCreated, makeIssue, makeSprint, makeSprintSection } from '@/test/issues';
import { server } from '@/test/server';
import { useCreateIssueMutation } from './use-create-issue-mutation';

describe('useCreateIssueMutation', () => {
  it('puts the created issue into the backlog cache with empty filter fields', async () => {
    server.use(issueIsCreated());
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const key = issueKeys.backlog('org-1', 'TKT');
    const existing = makeIssue({ key: 'TKT-1' });
    queryClient.setQueryData<BacklogResponse>(key, {
      sections: [{ kind: 'backlog', issues: [existing] }],
      velocity: null,
      velocitySprints: 0,
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useCreateIssueMutation('org-1', 'TKT'), { wrapper });

    await act(() => result.current.mutateAsync({ type: 'bug', title: 'Новая', storyPoints: 3 }));

    await waitFor(() => {
      const issues = queryClient.getQueryData<BacklogResponse>(key)?.sections[0]?.issues;
      expect(issues).toHaveLength(2);
      expect(issues?.[1]).toMatchObject({
        title: 'Новая',
        type: 'bug',
        assigneeId: null,
        epicId: null,
        labelIds: [],
        ready: false,
      });
    });
  });
});

describe('useCreateIssueMutation with a sprint section in the cache', () => {
  it('puts the created issue only into the backlog section', async () => {
    server.use(issueIsCreated());
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const key = issueKeys.backlog('org-1', 'TKT');
    const planned = makeSprintSection(makeSprint(), [makeIssue({ key: 'TKT-1' })]);
    queryClient.setQueryData<BacklogResponse>(key, {
      sections: [planned, { kind: 'backlog', issues: [] }],
      velocity: null,
      velocitySprints: 0,
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useCreateIssueMutation('org-1', 'TKT'), { wrapper });

    await act(() => result.current.mutateAsync({ type: 'task', title: 'Новая' }));

    await waitFor(() => {
      const [sprint, backlog] = queryClient.getQueryData<BacklogResponse>(key)?.sections ?? [];
      expect(sprint).toEqual(planned);
      expect(backlog?.issues.map(({ title }) => title)).toEqual(['Новая']);
    });
  });
});
