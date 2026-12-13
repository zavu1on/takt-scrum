import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import { invitationPreviewIs, makeInvitationPreview } from '@/test/invitations';
import { makeOrganizationItem, organizationsAre, visitsAccepted } from '@/test/organizations';
import { makeUser, meAs, meAsGuest } from '@/test/users';

describe('app', () => {
  it('renders NotFoundPage for an unknown route', async () => {
    server.use(meAsGuest());
    renderWithProviders('/no/such/page');
    expect(await screen.findByRole('heading', { name: 'Страница не найдена' })).toBeInTheDocument();
  });

  it('ThemeToggle toggles the dark class on <html>', async () => {
    server.use(meAsGuest());
    renderWithProviders('/login');
    await screen.findByRole('heading', { name: 'Вход' });
    const html = document.documentElement;
    expect(html).not.toHaveClass('dark');

    await userEvent.click(screen.getByRole('button', { name: /тема/i }));
    expect(html).not.toHaveClass('dark');
    await userEvent.click(screen.getByRole('button', { name: /тема/i }));
    expect(html).toHaveClass('dark');
  });

  it('keeps the guest theme after a reload of /login', async () => {
    server.use(meAsGuest());
    const first = renderWithProviders('/login');
    await first.findByRole('heading', { name: 'Вход' });
    await userEvent.click(screen.getByRole('button', { name: /тема/i }));
    await userEvent.click(screen.getByRole('button', { name: /тема/i }));
    expect(document.documentElement).toHaveClass('dark');

    first.unmount();
    document.documentElement.classList.remove('dark');
    renderWithProviders('/login');
    await screen.findByRole('heading', { name: 'Вход' });

    expect(document.documentElement).toHaveClass('dark');
  });

  it.each([
    ['/login', 'Sign in'],
    ['/signup', 'Sign up'],
    ['/forgot', 'Password recovery'],
    ['/reset/some-token', 'New password'],
    ['/no/such/page', 'Page not found'],
  ])('shows %s in English', async (path, heading) => {
    server.use(meAsGuest());
    renderWithProviders(path, { locale: 'en' });
    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
  });

  it('shows form validation errors in the interface language', async () => {
    server.use(meAsGuest());
    renderWithProviders('/signup', { locale: 'en' });
    await userEvent.click(await screen.findByRole('button', { name: 'Sign up' }));
    expect(await screen.findByText('Enter a name')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email')).toBeInTheDocument();
    expect(screen.getByText('The password must be at least 8 characters long')).toBeInTheDocument();
  });

  describe('access to pages by session', () => {
    it('sends a guest from a protected page to login with redirectTo', async () => {
      server.use(meAsGuest());
      const { router } = renderWithProviders('/onboarding');
      expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/login');
      expect(router.state.location.search).toBe('?redirectTo=%2Fonboarding');
    });

    it('keeps the query string in redirectTo', async () => {
      server.use(meAsGuest());
      const { router } = renderWithProviders('/onboarding?step=2');
      await screen.findByRole('heading', { name: 'Вход' });
      expect(router.state.location.search).toBe('?redirectTo=%2Fonboarding%3Fstep%3D2');
    });

    it.each(['/login', '/signup'])('sends a signed-in user from %s to the root', async (path) => {
      server.use(meAs(makeUser()), organizationsAre([]));
      const { router } = renderWithProviders(path);
      expect(
        await screen.findByRole('heading', { name: 'Добро пожаловать, Анна!' }),
      ).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/onboarding');
    });

    it('sends a signed-in user from /login to the first organization of the list', async () => {
      server.use(
        meAs(makeUser()),
        organizationsAre([
          makeOrganizationItem({ name: 'Beta', slug: 'beta' }),
          makeOrganizationItem({ name: 'Acme', slug: 'acme' }),
        ]),
        visitsAccepted(),
      );
      const { router } = renderWithProviders('/login');
      expect(await screen.findByRole('heading', { name: 'Beta' })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/o/beta');
    });

    it('shows login and signup pages to a guest', async () => {
      server.use(meAsGuest());
      const { router } = renderWithProviders('/signup');
      expect(await screen.findByRole('heading', { name: 'Регистрация' })).toBeInTheDocument();
      await router.navigate('/login');
      expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();
    });

    it('sends a guest from the root to login', async () => {
      server.use(meAsGuest());
      const { router } = renderWithProviders('/');
      expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/login');
    });

    it('sends a signed-in user without organizations from the root to onboarding', async () => {
      server.use(meAs(makeUser()), organizationsAre([]));
      const { router } = renderWithProviders('/');
      expect(
        await screen.findByRole('heading', { name: 'Добро пожаловать, Анна!' }),
      ).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/onboarding');
    });

    it('opens the first organization of the list from the root', async () => {
      server.use(
        meAs(makeUser()),
        organizationsAre([
          makeOrganizationItem({ name: 'Beta', slug: 'beta' }),
          makeOrganizationItem({ name: 'Acme', slug: 'acme' }),
        ]),
        visitsAccepted(),
      );
      const { router } = renderWithProviders('/');
      expect(await screen.findByRole('heading', { name: 'Beta' })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/o/beta');
    });

    it('opens the remaining organization when the last visited one is gone', async () => {
      server.use(
        meAs(makeUser()),
        organizationsAre([makeOrganizationItem({ name: 'Acme', slug: 'acme' })]),
        visitsAccepted(),
      );
      const { router } = renderWithProviders('/');
      expect(await screen.findByRole('heading', { name: 'Acme' })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/o/acme');
    });

    it('opens an invitation link to a guest and to a signed-in user without redirecting', async () => {
      server.use(invitationPreviewIs(makeInvitationPreview()));

      server.use(meAsGuest());
      const guest = renderWithProviders('/invite/some-token');
      expect(await screen.findByText('Анна приглашает вас в Acme')).toBeInTheDocument();
      expect(guest.router.state.location.pathname).toBe('/invite/some-token');
      guest.unmount();

      server.use(meAs(makeUser()));
      const signedIn = renderWithProviders('/invite/some-token');
      expect(await screen.findByText('Анна приглашает вас в Acme')).toBeInTheDocument();
      expect(signedIn.router.state.location.pathname).toBe('/invite/some-token');
    });

    it('sends the user to login when the session has expired since the last visit', async () => {
      server.use(meAs(makeUser()));
      const { router } = renderWithProviders('/onboarding');
      expect(
        await screen.findByRole('heading', { name: 'Добро пожаловать, Анна!' }),
      ).toBeInTheDocument();

      server.use(meAsGuest());
      await router.navigate('/');
      await router.navigate('/onboarding');
      expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/login');
    });

    it.each([
      ['/forgot', 'Восстановление пароля'],
      ['/reset/some-token', 'Новый пароль'],
    ])('opens %s to a guest and to a signed-in user', async (path, heading) => {
      server.use(meAsGuest());
      const guest = renderWithProviders(path);
      expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
      expect(guest.router.state.location.pathname).toBe(path);
      guest.unmount();

      server.use(meAs(makeUser()));
      const signedIn = renderWithProviders(path);
      expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
      expect(signedIn.router.state.location.pathname).toBe(path);
    });
  });
});
