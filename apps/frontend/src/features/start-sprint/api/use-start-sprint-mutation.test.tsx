import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { watchHomeQueries } from '@/test/home';
import { server } from '@/test/server';
import { sprintIsStarted } from '@/test/sprints';
import { useStartSprintMutation } from './use-start-sprint-mutation';

describe('useStartSprintMutation and the home', () => {
  it('reads my issues and the active sprints again after the start', async () => {
    server.use(sprintIsStarted());
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () => useStartSprintMutation('org-1', 'TKT', '6d2e3f63-7b1b-4b4c-8e72-000000000001'),
      { wrapper },
    );
    const reads = await watchHomeQueries(queryClient);

    await act(() =>
      result.current.mutateAsync({
        goal: 'Цель',
        startDate: '2027-01-04',
        endDate: '2027-01-17',
      }),
    );

    await waitFor(() => expect(reads).toEqual({ myIssues: 2, activeSprints: 2 }));
  });
});
