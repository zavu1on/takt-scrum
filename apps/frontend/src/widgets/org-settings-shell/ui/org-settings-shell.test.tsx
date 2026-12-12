import { screen, within } from '@testing-library/react';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';

function setup(role: 'owner' | 'admin' | 'member') {
  const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme', role });
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    organizationDetailIs(makeOrganizationDetail(acme)),
    visitsAccepted(),
  );
}

describe('OrgSettingsShell', () => {
  it.each(['owner', 'admin'] as const)('lists three sections for %s', async (role) => {
    setup(role);
    renderWithProviders('/o/acme/settings/members');
    const nav = await screen.findByRole('navigation', { name: 'Разделы настроек организации' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Основное', 'Участники', 'Приглашения']);
  });

  it('hides the invitations section from a member', async () => {
    setup('member');
    renderWithProviders('/o/acme/settings/members');
    const nav = await screen.findByRole('navigation', { name: 'Разделы настроек организации' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Основное', 'Участники']);
  });

  it('opens the general section from /o/acme/settings', async () => {
    setup('owner');
    const { router } = renderWithProviders('/o/acme/settings');
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/settings/general'));
    expect(
      await screen.findByRole('heading', { name: 'Настройки организации', level: 1 }),
    ).toBeInTheDocument();
    const general = await screen.findByRole('link', { name: 'Основное' });
    await vi.waitFor(() => expect(general).toHaveAttribute('aria-current', 'page'));
  });

  it('shows «Недостаточно прав» to a member who opens the invitations address', async () => {
    setup('member');
    renderWithProviders('/o/acme/settings/invitations');
    expect(await screen.findByText('Недостаточно прав')).toBeInTheDocument();
  });
});
