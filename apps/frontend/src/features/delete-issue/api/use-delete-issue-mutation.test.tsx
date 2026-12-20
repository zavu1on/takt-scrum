import type { BacklogResponse } from '@takt/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { issueKeys } from '@/entities/issue';
import { issueIsDeleted, makeIssue, makeSprint, makeSprintSection } from '@/test/issues';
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
