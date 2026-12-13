import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs, meAsGuest } from '@/test/users';

describe('SettingsShell', () => {
  it('sends a guest from the security settings to login and remembers the address', async () => {
    server.use(meAsGuest());
    const { router } = renderWithProviders('/me/security');
    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toBe('?redirectTo=%2Fme%2Fsecurity');
  });

  it('opens the profile section from /me', async () => {
    server.use(meAs(makeUser()));
    const { router } = renderWithProviders('/me');
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/me/profile'));
    expect(await screen.findByRole('heading', { name: 'Настройки', level: 1 })).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(screen.getByRole('link', { name: 'Профиль' })).toHaveAttribute('aria-current', 'page'),
    );
  });

  it('sends a guest from /me to login', async () => {
    server.use(meAsGuest());
    const { router } = renderWithProviders('/me');
    await screen.findByRole('heading', { name: 'Вход' });
    expect(router.state.location.search).toBe('?redirectTo=%2Fme');
  });

  it('lists the four sections and marks the current one after a navigation', async () => {
    server.use(meAs(makeUser()));
    renderWithProviders('/me/profile');
    const nav = await screen.findByRole('navigation', { name: 'Разделы настроек' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Профиль', 'Оформление', 'Безопасность', 'Аккаунт']);
    expect(within(nav).getByRole('link', { name: 'Профиль' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'Безопасность' })).not.toHaveAttribute(
      'aria-current',
    );

    await userEvent.click(within(nav).getByRole('link', { name: 'Безопасность' }));

    expect(
      await screen.findByRole('heading', { name: 'Безопасность', level: 2 }),
    ).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Безопасность' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'Профиль' })).not.toHaveAttribute('aria-current');
  });

  it.each([
    ['/me/appearance', 'Оформление'],
    ['/me/account', 'Аккаунт'],
  ])('opens %s inside the shell', async (path, name) => {
    server.use(meAs(makeUser()));
    renderWithProviders(path);
    expect(await screen.findByRole('link', { name })).toHaveAttribute('aria-current', 'page');
  });

  it('keeps the unverified email banner on settings pages', async () => {
    server.use(meAs(makeUser({ emailVerified: false })));
    renderWithProviders('/me/security');
    expect(await screen.findByText('Email не подтверждён')).toBeInTheDocument();
  });

  it('shows the verification toast on /me/profile and clears the flag', async () => {
    server.use(meAs(makeUser({ emailVerified: true })));
    const { router } = renderWithProviders('/me/profile?emailVerified=true');
    expect(await screen.findByText('Email подтверждён')).toBeInTheDocument();
    await vi.waitFor(() => expect(router.state.location.search).toBe(''));
    expect(router.state.location.pathname).toBe('/me/profile');
  });
});
