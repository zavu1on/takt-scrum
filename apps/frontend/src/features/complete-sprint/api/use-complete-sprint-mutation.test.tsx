import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { watchHomeQueries } from '@/test/home';
import { makeSprint } from '@/test/issues';
import { server } from '@/test/server';
import { sprintIsCompleted } from '@/test/sprints';
import { useCompleteSprintMutation } from './use-complete-sprint-mutation';

describe('useCompleteSprintMutation and the home', () => {
  it('reads my issues and the active sprints again after the completion', async () => {
    const sprint = makeSprint({ status: 'active' });
    server.use(sprintIsCompleted(sprint));
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useCompleteSprintMutation('org-1', 'TKT', sprint.id), {
      wrapper,
    });
    const reads = await watchHomeQueries(queryClient);

    await act(() => result.current.mutateAsync({ openIssuesTo: 'backlog' }));

    await waitFor(() => expect(reads).toEqual({ myIssues: 2, activeSprints: 2 }));
  });
});
