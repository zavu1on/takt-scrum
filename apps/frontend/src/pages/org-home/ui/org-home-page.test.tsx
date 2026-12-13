import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import { makeOrganizationItem, organizationsAre, visitsAccepted } from '@/test/organizations';
import { makeUser, meAs } from '@/test/users';

const member = (userId: string) => ({
  membershipId: `7f1c2a52-6a0e-4a3b-9d61-${userId.padStart(12, '0')}`,
  userId: `3f1c2a52-6a0e-4a3b-9d61-${userId.padStart(12, '0')}`,
  name: `User ${userId}`,
  email: `u${userId}@example.com`,
  avatarUrl: null,
  role: 'member',
  joinedAt: '2026-01-01T00:00:00.000Z',
});

function membersAre(count: number) {
  return http.get('*/api/organizations/:orgId/members', () =>
    HttpResponse.json(Array.from({ length: count }, (_, i) => member(String(i + 1)))),
  );
}

describe('OrgHomePage', () => {
  it('suggests inviting colleagues when the user is the only member', async () => {
    server.use(
      meAs(makeUser()),
      organizationsAre([makeOrganizationItem({ name: 'Acme', slug: 'acme' })]),
      visitsAccepted(),
      membersAre(1),
    );
    renderWithProviders('/o/acme');
    const link = await screen.findByRole('link', { name: 'Пригласить коллег' });
    expect(link).toHaveAttribute('href', '/o/acme/settings/invitations');
  });

  it('shows no suggestion when there are colleagues', async () => {
    server.use(
      meAs(makeUser()),
      organizationsAre([makeOrganizationItem({ name: 'Acme', slug: 'acme' })]),
      visitsAccepted(),
      membersAre(2),
    );
    renderWithProviders('/o/acme');
    await screen.findByRole('heading', { name: 'Acme' });
    await vi.waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Пригласить коллег' })).toBeNull(),
    );
    expect(screen.queryByText(/единственный участник/)).not.toBeInTheDocument();
  });
});
