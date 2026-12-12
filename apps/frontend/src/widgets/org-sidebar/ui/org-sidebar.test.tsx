import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
import { setViewportWidth } from '@/test/viewport';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });

function signedIn() {
  server.use(meAs(makeUser()), organizationsAre([acme]), visitsAccepted());
}

describe('OrgSidebar on a wide screen', () => {
  let reset: () => void;
  beforeEach(() => {
    reset = setViewportWidth(1280);
  });
  afterEach(() => reset());

  it('shows the navigation with the current page marked', async () => {
    signedIn();
    renderWithProviders('/o/acme');
    const nav = await screen.findByRole('navigation', { name: 'Организация' });
    expect(within(nav).getByRole('link', { name: 'Главная' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const settings = within(nav).getByRole('link', { name: 'Настройки организации' });
    expect(settings).toHaveAttribute('href', '/o/acme/settings');
    expect(settings).not.toHaveAttribute('aria-current');
  });

  it('has no menu button in the header', async () => {
    signedIn();
    renderWithProviders('/o/acme');
    await screen.findByRole('navigation', { name: 'Организация' });
    expect(screen.queryByRole('button', { name: 'Меню' })).not.toBeInTheDocument();
  });

  it.each(['/onboarding', '/me/profile'])('is absent on %s', async (path) => {
    signedIn();
    renderWithProviders(path);
    await screen.findByRole('link', { name: 'Takt' });
    expect(screen.queryByRole('navigation', { name: 'Организация' })).not.toBeInTheDocument();
  });
});

describe('OrgSidebar on a narrow screen', () => {
  let reset: () => void;
  beforeEach(() => {
    reset = setViewportWidth(390);
  });
  afterEach(() => reset());

  it('is hidden until the menu button of the header opens it over the page', async () => {
    signedIn();
    renderWithProviders('/o/acme');
    const button = await screen.findByRole('button', { name: 'Меню' });
    expect(screen.queryByRole('navigation', { name: 'Организация' })).not.toBeInTheDocument();

    await userEvent.click(button);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('link', { name: 'Настройки организации' })).toBeInTheDocument();
  });

  it('closes after a navigation item is chosen', async () => {
    signedIn();
    server.use(organizationDetailIs(makeOrganizationDetail(acme)));
    const { router } = renderWithProviders('/o/acme');
    await userEvent.click(await screen.findByRole('button', { name: 'Меню' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('link', { name: 'Настройки организации' }));

    // The settings address redirects to its first section, which loads the organization.
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/settings/general'));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('closes on Escape', async () => {
    signedIn();
    renderWithProviders('/o/acme');
    await userEvent.click(await screen.findByRole('button', { name: 'Меню' }));
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it.each(['/onboarding', '/me/profile'])('has no menu button on %s', async (path) => {
    signedIn();
    renderWithProviders(path);
    await screen.findByRole('link', { name: 'Takt' });
    expect(screen.queryByRole('button', { name: 'Меню' })).not.toBeInTheDocument();
  });

  it('has no menu button on the wizard step of a known organization', async () => {
    signedIn();
    renderWithProviders('/onboarding/new/acme/colleagues');
    await screen.findByText('Шаг 2 из 2. Коллеги');
    expect(screen.queryByRole('button', { name: 'Меню' })).not.toBeInTheDocument();
  });
});
