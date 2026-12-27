import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { watchHomeQueries } from '@/test/home';
import { issueIsBlocked, makeIssueDetail } from '@/test/issues';
import { watchSprintPulse } from '@/test/pulse';
import { server } from '@/test/server';
import { useBlockIssueMutation } from './use-block-issue-mutation';
import { useUnblockIssueMutation } from './use-unblock-issue-mutation';

const card = makeIssueDetail({ key: 'TKT-1' });

/** Both mutations of the blocker, under one name each. */
function useBlockerMutations() {
  return {
    block: useBlockIssueMutation('org-1', 'TKT', card.key),
    unblock: useUnblockIssueMutation('org-1', 'TKT', card.key),
  };
}

describe('the blocker mutations and the Pulse', () => {
  it('reads the Pulse again after unblock', async () => {
    server.use(
      http.delete('*/api/organizations/:orgId/projects/:key/issues/:issueRef/blocker', () =>
        HttpResponse.json(card),
      ),
    );
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(useBlockerMutations, { wrapper });
    const pulse = await watchSprintPulse(queryClient);

    await act(() => result.current.unblock.mutateAsync());

    await waitFor(() => expect(pulse.reads).toBe(2));
  });
});

describe('the blocker mutations and the home', () => {
  it.each(['block', 'unblock'] as const)(
    'reads my issues and the active sprints again after %s',
    async (action) => {
      server.use(
        issueIsBlocked(card),
        http.delete('*/api/organizations/:orgId/projects/:key/issues/:issueRef/blocker', () =>
          HttpResponse.json(card),
        ),
      );
      const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
      const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      );
      const { result } = renderHook(useBlockerMutations, { wrapper });
      const reads = await watchHomeQueries(queryClient);

      await act(async () => {
        if (action === 'block')
          await result.current.block.mutateAsync({ reason: 'Ждём доступ', blockingIssueId: null });
        else await result.current.unblock.mutateAsync();
      });

      await waitFor(() => expect(reads).toEqual({ myIssues: 2, activeSprints: 2 }));
    },
  );
});
