import type { BacklogResponse } from '@takt/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { issueKeys } from '@/entities/issue';
import { issueIsMoved, makeIssue, makeSprint, makeSprintSection } from '@/test/issues';
import { server } from '@/test/server';
import { useRankIssueMutation } from './use-rank-issue-mutation';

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
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useRankIssueMutation('org-1', 'TKT'), { wrapper });

    await act(() => result.current.mutateAsync({ issueId: first.id, afterIssueId: second.id }));

    await waitFor(() => {
      const [sprint, backlog] = queryClient.getQueryData<BacklogResponse>(key)?.sections ?? [];
      expect(sprint).toEqual(planned);
      expect(backlog?.issues.map(({ id }) => id)).toEqual([second.id, first.id]);
    });
  });
});
