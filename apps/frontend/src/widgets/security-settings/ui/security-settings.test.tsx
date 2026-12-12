import { screen, within } from '@testing-library/react';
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

describe('security section', () => {
  it('shows the email row, the password row, the method and the link button for a password user', async () => {
    server.use(meAs(makeUser({ emailVerified: true })), providers(true), accounts('credential'));
    renderWithProviders('/me/security');

    expect(await screen.findByRole('heading', { name: 'Безопасность' })).toBeInTheDocument();
    const email = await screen.findByRole('group', { name: 'Email' });
    expect(email).toHaveTextContent('anna@example.com');
    expect(email).toHaveTextContent('подтверждён');
    expect(within(email).getByRole('button', { name: 'Изменить' })).toBeInTheDocument();
    const password = screen.getByRole('group', { name: 'Пароль' });
    expect(within(password).getByRole('button', { name: 'Изменить' })).toBeInTheDocument();
    const methods = await screen.findByRole('list', { name: 'Способы входа' });
    expect(methods).toHaveTextContent('Пароль');
    expect(methods).not.toHaveTextContent('GitHub');
    expect(screen.getByRole('button', { name: 'Привязать GitHub' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Задать пароль' })).not.toBeInTheDocument();
  });

  it('shows GitHub and the set-password button for a user without a password', async () => {
    server.use(meAs(makeUser()), providers(true), accounts('github'));
    renderWithProviders('/me/security');
    const methods = await screen.findByRole('list', { name: 'Способы входа' });
    await vi.waitFor(() => expect(methods).toHaveTextContent('GitHub'));
    expect(methods).not.toHaveTextContent('Пароль');
    expect(screen.queryByRole('button', { name: 'Привязать GitHub' })).not.toBeInTheDocument();
    const password = await screen.findByRole('group', { name: 'Пароль' });
    expect(password).toHaveTextContent('Пароль не задан');
    expect(within(password).getByRole('button', { name: 'Задать пароль' })).toBeInTheDocument();
    expect(within(password).queryByRole('button', { name: 'Изменить' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Текущий пароль')).not.toBeInTheDocument();
  });

  it('opens one form at a time, moves focus to the first field and resets the closed form', async () => {
    server.use(meAs(makeUser()), providers(true), accounts('credential'));
    renderWithProviders('/me/security');

    const password = await screen.findByRole('group', { name: 'Пароль' });
    const email = screen.getByRole('group', { name: 'Email' });
    await userEvent.click(within(password).getByRole('button', { name: 'Изменить' }));
    expect(screen.getByLabelText('Текущий пароль')).toHaveFocus();
    await userEvent.type(screen.getByLabelText('Текущий пароль'), 'secret');

    await userEvent.click(within(email).getByRole('button', { name: 'Изменить' }));
    expect(screen.getByLabelText('Новый email')).toHaveFocus();
    expect(screen.getByLabelText('Новый email').closest('[inert]')).toBeNull();
    expect(screen.getByLabelText('Текущий пароль').closest('[inert]')).not.toBeNull();
    expect(screen.getByLabelText('Текущий пароль')).toHaveValue('');
  });

  it('collapses the open form on cancel', async () => {
    server.use(meAs(makeUser()), providers(true), accounts('credential'));
    renderWithProviders('/me/security');

    const email = await screen.findByRole('group', { name: 'Email' });
    await userEvent.click(within(email).getByRole('button', { name: 'Изменить' }));
    await userEvent.click(within(email).getByRole('button', { name: 'Отмена' }));
    expect(screen.getByLabelText('Новый email').closest('[inert]')).not.toBeNull();
  });

  it('collapses the password form after a successful change', async () => {
    server.use(
      meAs(makeUser()),
      providers(true),
      accounts('credential'),
      http.post('*/api/auth/change-password', () =>
        HttpResponse.json({ token: 't', user: makeUser() }),
      ),
    );
    renderWithProviders('/me/security');
    const password = await screen.findByRole('group', { name: 'Пароль' });
    await userEvent.click(within(password).getByRole('button', { name: 'Изменить' }));
    await userEvent.type(screen.getByLabelText('Текущий пароль'), 'old-password');
    await userEvent.type(screen.getByLabelText('Новый пароль'), 'new-password-1');
    await userEvent.click(screen.getByRole('button', { name: 'Сменить пароль' }));

    expect(await screen.findByText('Пароль изменён')).toBeInTheDocument();
    expect(screen.getByLabelText('Текущий пароль').closest('[inert]')).not.toBeNull();
  });

  it('shows the sent letter in the password row after «Задать пароль»', async () => {
    server.use(
      meAs(makeUser({ email: 'boris@example.com' })),
      providers(true),
      accounts('github'),
      http.post('*/api/auth/request-password-reset', () => HttpResponse.json({ status: true })),
    );
    renderWithProviders('/me/security');
    const password = await screen.findByRole('group', { name: 'Пароль' });
    await userEvent.click(await within(password).findByRole('button', { name: 'Задать пароль' }));
    expect(
      await within(password).findByText('Письмо отправлено на boris@example.com'),
    ).toBeInTheDocument();
  });

  it('hides the link button when GitHub sign-in is disabled', async () => {
    server.use(meAs(makeUser()), providers(false), accounts('credential'));
    renderWithProviders('/me/security');
    await screen.findByRole('list', { name: 'Способы входа' });
    expect(screen.queryByRole('button', { name: 'Привязать GitHub' })).not.toBeInTheDocument();
  });

  it('hides the link button when GitHub is already linked', async () => {
    server.use(meAs(makeUser()), providers(true), accounts('credential', 'github'));
    renderWithProviders('/me/security');
    const methods = await screen.findByRole('list', { name: 'Способы входа' });
    await vi.waitFor(() => expect(methods).toHaveTextContent('GitHub'));
    expect(screen.queryByRole('button', { name: 'Привязать GitHub' })).not.toBeInTheDocument();
  });

  it('starts linking with the security page as callback and error callback', async () => {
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
    renderWithProviders('/me/security');
    await userEvent.click(await screen.findByRole('button', { name: 'Привязать GitHub' }));

    await vi.waitFor(() => expect(body).toBeDefined());
    expect(body).toMatchObject({
      provider: 'github',
      callbackURL: '/me/security',
      errorCallbackURL: '/me/security',
    });
  });

  it('shows the link error from the query', async () => {
    server.use(meAs(makeUser()), providers(true), accounts('credential'));
    renderWithProviders('/me/security?error=account_already_linked_to_different_user');
    expect(
      await screen.findByText('Этот аккаунт GitHub уже привязан к другому пользователю'),
    ).toBeInTheDocument();
  });

  it('does not show a link error for a verification failure', async () => {
    server.use(meAs(makeUser()), providers(true), accounts('credential'));
    renderWithProviders('/me/security?emailVerified=true&error=invalid_token');
    await screen.findByRole('list', { name: 'Способы входа' });
    expect(screen.queryByText(/Не удалось войти через GitHub/)).not.toBeInTheDocument();
  });
});
