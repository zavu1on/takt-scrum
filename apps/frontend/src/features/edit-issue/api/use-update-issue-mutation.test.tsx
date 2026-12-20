import type { BacklogResponse } from '@takt/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { issueKeys } from '@/entities/issue';
import {
  issueDetailIs,
  issueUpdates,
  makeIssue,
  makeIssueDetail,
  makeSprint,
  makeSprintSection,
} from '@/test/issues';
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
