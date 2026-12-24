import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { useCurrentUser } from '@/entities/session';
import { watchHomeQueries } from '@/test/home';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';
import { useRemoveProjectMember } from './use-remove-project-member';

const me = makeUser();

async function setup() {
  server.use(
    meAs(me),
    http.delete(
      '*/api/organizations/:orgId/projects/:key/members/:membershipId',
      () => new HttpResponse(null, { status: 204 }),
    ),
  );
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () => ({ user: useCurrentUser(), remove: useRemoveProjectMember('org-1', 'TKT') }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.user.data).toBeDefined());
  const reads = await watchHomeQueries(queryClient);
  const remove = (userId: string) =>
    act(() => result.current.remove.mutateAsync({ membershipId: 'membership-1', userId }));
  return { queryClient, remove, reads };
}

describe('useRemoveProjectMember and the home', () => {
  it('reads my issues again when the user removes themselves', async () => {
    const { remove, reads } = await setup();

    await remove(me.id);

    await waitFor(() => expect(reads.myIssues).toBe(2));
  });

  it('keeps my issues when another member is removed', async () => {
    const { queryClient, remove, reads } = await setup();

    await remove('another-user');

    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(reads.myIssues).toBe(1);
  });
});
