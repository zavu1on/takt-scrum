import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { server } from '@/test/server';
import { canManage } from './can-manage';
import { useCurrentOrganization } from './use-current-organization';

const ACME = {
  id: '6f1c2a52-6a0e-4a3b-9d61-0a1f6a0f0a11',
  name: 'Acme',
  slug: 'acme',
  logoUrl: null,
  role: 'admin',
};

function wrapperAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/o/:orgSlug/*" element={children} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
  };
}

describe('useCurrentOrganization', () => {
  it('finds the organization of the address by its slug', async () => {
    server.use(http.get('*/api/organizations', () => HttpResponse.json([ACME])));
    const { result } = renderHook(() => useCurrentOrganization(), {
      wrapper: wrapperAt('/o/acme/settings'),
    });
    expect(result.current.isPending).toBe(true);
    await waitFor(() => expect(result.current.organization).toMatchObject({ name: 'Acme' }));
  });

  it('finds nothing for a slug that is not in the list', async () => {
    server.use(http.get('*/api/organizations', () => HttpResponse.json([ACME])));
    const { result } = renderHook(() => useCurrentOrganization(), {
      wrapper: wrapperAt('/o/beta'),
    });
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.organization).toBeUndefined();
  });
});

describe('canManage', () => {
  it.each([
    ['owner', true],
    ['admin', true],
    ['member', false],
  ] as const)('%s -> %s', (role, expected) => {
    expect(canManage(role)).toBe(expected);
  });
});
