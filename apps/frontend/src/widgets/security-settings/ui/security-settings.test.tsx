import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import { makeUser, meAs } from '@/test/users';

const providers = (github: boolean) =>
  http.get('*/api/auth-providers', () => HttpResponse.json({ github }));

const accounts = (...providerIds: string[]) =>
  http.get('*/api/auth/list-accounts', () =>
    HttpResponse.json(
      providerIds.map((providerId, i) => ({
        id: `acc-${i}`,
        providerId,
        accountId: `ext-${i}`,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        userId: 'u',
        scopes: [],
      })),
    ),
  );

describe('security settings on the onboarding page', () => {
  it('shows the password method, the link button and both forms for a password user', async () => {
    server.use(meAs(makeUser()), providers(true), accounts('credential'));
    renderWithProviders('/onboarding');

    expect(await screen.findByRole('heading', { name: 'Безопасность' })).toBeInTheDocument();
    const methods = await screen.findByRole('list', { name: 'Способы входа' });
    expect(methods).toHaveTextContent('Пароль');
    expect(methods).not.toHaveTextContent('GitHub');
    expect(screen.getByRole('button', { name: 'Привязать GitHub' })).toBeInTheDocument();
    expect(screen.getByLabelText('Новый email')).toBeInTheDocument();
    expect(screen.getByLabelText('Текущий пароль')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Задать пароль' })).not.toBeInTheDocument();
  });

  it('shows GitHub and the set-password button for a user without a password', async () => {
    server.use(meAs(makeUser()), providers(true), accounts('github'));
    renderWithProviders('/onboarding');
    const methods = await screen.findByRole('list', { name: 'Способы входа' });
    await vi.waitFor(() => expect(methods).toHaveTextContent('GitHub'));
    expect(methods).not.toHaveTextContent('Пароль');
    expect(screen.queryByRole('button', { name: 'Привязать GitHub' })).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Задать пароль' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Текущий пароль')).not.toBeInTheDocument();
  });

  it('hides the link button when GitHub sign-in is disabled', async () => {
    server.use(meAs(makeUser()), providers(false), accounts('credential'));
    renderWithProviders('/onboarding');
    await screen.findByRole('list', { name: 'Способы входа' });
    expect(screen.queryByRole('button', { name: 'Привязать GitHub' })).not.toBeInTheDocument();
  });

  it('hides the link button when GitHub is already linked', async () => {
    server.use(meAs(makeUser()), providers(true), accounts('credential', 'github'));
    renderWithProviders('/onboarding');
    const methods = await screen.findByRole('list', { name: 'Способы входа' });
    await vi.waitFor(() => expect(methods).toHaveTextContent('GitHub'));
    expect(screen.queryByRole('button', { name: 'Привязать GitHub' })).not.toBeInTheDocument();
  });

  it('starts linking with the onboarding page as callback and error callback', async () => {
    let body: Record<string, unknown> | undefined;
    server.use(
      meAs(makeUser()),
      providers(true),
      accounts('credential'),
      http.post('*/api/auth/link-social', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          url: 'https://github.com/login/oauth/authorize',
          redirect: false,
        });
      }),
    );
    renderWithProviders('/onboarding');
    await userEvent.click(await screen.findByRole('button', { name: 'Привязать GitHub' }));

    await vi.waitFor(() => expect(body).toBeDefined());
    expect(body).toMatchObject({
      provider: 'github',
      callbackURL: '/onboarding',
      errorCallbackURL: '/onboarding',
    });
  });

  it('shows the link error from the query', async () => {
    server.use(meAs(makeUser()), providers(true), accounts('credential'));
    renderWithProviders('/onboarding?error=account_already_linked_to_different_user');
    expect(
      await screen.findByText('Этот аккаунт GitHub уже привязан к другому пользователю'),
    ).toBeInTheDocument();
  });

  it('does not show a link error for a verification failure', async () => {
    server.use(meAs(makeUser()), providers(true), accounts('credential'));
    renderWithProviders('/onboarding?emailVerified=true&error=invalid_token');
    await screen.findByRole('list', { name: 'Способы входа' });
    expect(screen.queryByText(/Не удалось войти через GitHub/)).not.toBeInTheDocument();
  });
});
