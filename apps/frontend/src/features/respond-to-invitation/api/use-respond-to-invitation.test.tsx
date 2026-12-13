import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { makeOrganizationItem } from '@/test/organizations';
import { server } from '@/test/server';
import {
  useAcceptInvitationByToken,
  useDeclineInvitationByToken,
} from './use-respond-to-invitation';

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('respond to an invitation by token', () => {
  it('accepts with the token in the path and resolves with the organization', async () => {
    const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
    const paths: string[] = [];
    server.use(
      http.post('*/api/invitations/:token/accept', ({ request }) => {
        paths.push(new URL(request.url).pathname);
        return HttpResponse.json({
          ...acme,
          timezone: 'Europe/Moscow',
          workingDays: [1, 2, 3, 4, 5],
          membersCanCreateProjects: false,
        });
      }),
    );
    const { result } = renderHook(() => useAcceptInvitationByToken(), { wrapper });
    result.current.mutate('tok en');
    await waitFor(() => expect(result.current.data?.slug).toBe('acme'));
    expect(paths).toEqual(['/api/invitations/tok%20en/accept']);
  });

  it('declines with the token in the path', async () => {
    const paths: string[] = [];
    server.use(
      http.post('*/api/invitations/:token/decline', ({ request }) => {
        paths.push(new URL(request.url).pathname);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { result } = renderHook(() => useDeclineInvitationByToken(), { wrapper });
    result.current.mutate('abc');
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(paths).toEqual(['/api/invitations/abc/decline']);
  });
});
