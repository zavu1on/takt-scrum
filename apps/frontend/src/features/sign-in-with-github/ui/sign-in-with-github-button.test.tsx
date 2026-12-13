import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import { SignInWithGithubButton } from './sign-in-with-github-button';
import { meAsGuest } from '@/test/users';

const providers = (github: boolean) =>
  http.get('*/api/auth-providers', () => HttpResponse.json({ github }));

function socialHandler(onBody: (body: Record<string, unknown>) => void) {
  return http.post('*/api/auth/sign-in/social', async ({ request }) => {
    onBody((await request.json()) as Record<string, unknown>);
    // `redirect: false` keeps the client from navigating jsdom.
    return HttpResponse.json({ url: 'https://github.com/login/oauth/authorize', redirect: false });
  });
}

const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

describe('sign in with GitHub on the sign-up page', () => {
  it('starts explicit sign-up with the browser time zone and the page as error callback', async () => {
    let body: Record<string, unknown> | undefined;
    server.use(
      meAsGuest(),
      providers(true),
      socialHandler((b) => (body = b)),
    );
    renderWithProviders('/signup');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Зарегистрироваться через GitHub' }),
    );

    await vi.waitFor(() => expect(body).toBeDefined());
    expect(body).toMatchObject({
      provider: 'github',
      callbackURL: '/',
      newUserCallbackURL: '/',
      errorCallbackURL: '/signup',
      requestSignUp: true,
      additionalData: { timezone },
    });
  });

  it.each(['ru', 'en'] as const)(
    'passes the interface language %s in additionalData of the sign-up',
    async (locale) => {
      let body: Record<string, unknown> | undefined;
      server.use(
        meAsGuest(),
        providers(true),
        socialHandler((b) => (body = b)),
      );
      renderWithProviders('/signup', { locale });
      await userEvent.click(
        await screen.findByRole('button', {
          name: locale === 'ru' ? 'Зарегистрироваться через GitHub' : 'Sign up with GitHub',
        }),
      );

      await vi.waitFor(() => expect(body).toBeDefined());
      expect(body).toMatchObject({ additionalData: { timezone, locale } });
    },
  );

  it('hides the button when GitHub is disabled', async () => {
    server.use(meAsGuest(), providers(false));
    renderWithProviders('/signup');
    await screen.findByRole('button', { name: 'Зарегистрироваться' });
    expect(
      screen.queryByRole('button', { name: 'Зарегистрироваться через GitHub' }),
    ).not.toBeInTheDocument();
  });
});

describe('sign in with GitHub on the login page', () => {
  it('starts sign-in without explicit sign-up', async () => {
    let body: Record<string, unknown> | undefined;
    server.use(
      meAsGuest(),
      providers(true),
      socialHandler((b) => (body = b)),
    );
    renderWithProviders('/login');
    await userEvent.click(await screen.findByRole('button', { name: 'Войти через GitHub' }));

    await vi.waitFor(() => expect(body).toBeDefined());
    expect(body).toMatchObject({
      provider: 'github',
      callbackURL: '/',
      newUserCallbackURL: '/',
      errorCallbackURL: '/login',
      additionalData: { timezone },
    });
    expect(body).not.toHaveProperty('requestSignUp');
  });

  it('hides the button when GitHub is disabled', async () => {
    server.use(meAsGuest(), providers(false));
    renderWithProviders('/login');
    await screen.findByLabelText('Email');
    expect(screen.queryByRole('button', { name: 'Войти через GitHub' })).not.toBeInTheDocument();
  });
});

describe('sign in with GitHub with a return address', () => {
  it('returns to the given address after sign-up and sign-in', async () => {
    let body: Record<string, unknown> | undefined;
    server.use(
      providers(true),
      socialHandler((b) => (body = b)),
    );
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <SignInWithGithubButton mode="sign-up" callbackURL="/invite/abc123" />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Зарегистрироваться через GitHub' }),
    );

    await vi.waitFor(() => expect(body).toBeDefined());
    expect(body).toMatchObject({
      callbackURL: '/invite/abc123',
      newUserCallbackURL: '/invite/abc123',
    });
  });
});
