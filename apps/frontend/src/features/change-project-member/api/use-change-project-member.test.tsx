import type { ProjectMemberResponse } from '@takt/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { useCurrentUser } from '@/entities/session';
import { watchHomeQueries } from '@/test/home';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';
import { useChangeProjectMember } from './use-change-project-member';

const me = makeUser();

const answer: ProjectMemberResponse = {
  membershipId: '7f1c2a52-6a0e-4a3b-9d61-000000000001',
  userId: me.id,
  name: me.name,
  email: me.email,
  avatarUrl: null,
  role: 'viewer',
  scrumRole: null,
  addedAt: '2026-01-01T00:00:00.000Z',
};

async function setup() {
  server.use(
    meAs(me),
    http.patch('*/api/organizations/:orgId/projects/:key/members/:membershipId', () =>
      HttpResponse.json(answer),
    ),
  );
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () => ({ user: useCurrentUser(), change: useChangeProjectMember('org-1', 'TKT') }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.user.data).toBeDefined());
  const reads = await watchHomeQueries(queryClient);
  const change = (userId: string) =>
    act(() =>
      result.current.change.mutateAsync({
        membershipId: answer.membershipId,
        userId,
        changes: { role: 'viewer' },
      }),
    );
  return { queryClient, change, reads };
}

describe('useChangeProjectMember and the home', () => {
  it('reads my issues again when the user changes their own role', async () => {
    const { change, reads } = await setup();

    await change(me.id);

    await waitFor(() => expect(reads.myIssues).toBe(2));
  });

  it('keeps my issues when the role of another member changes', async () => {
    const { queryClient, change, reads } = await setup();

    await change('another-user');

    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(reads.myIssues).toBe(1);
  });
});
