import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import { makeUser, meAs, meAsGuest } from '@/test/users';

const accounts = (...providerIds: string[]) =>
  http.get('*/api/auth/list-accounts', () =>
    HttpResponse.json(providerIds.map((providerId, i) => ({ id: `a${i}`, providerId }))),
  );

async function openDialog() {
  await userEvent.click(await screen.findByRole('button', { name: 'Удалить аккаунт' }));
  return screen.findByRole('alertdialog');
}

describe('account deletion on the account page', () => {
  it('deletes the account with the password and opens the login page with the notice', async () => {
    let body: Record<string, unknown> | undefined;
    server.use(
      meAs(makeUser()),
      accounts('credential'),
      http.delete('*/api/me', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        server.use(meAsGuest());
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { router } = renderWithProviders('/me/account');
    const dialog = await openDialog();
    await userEvent.type(within(dialog).getByLabelText('Пароль'), 'secret-password');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Удалить аккаунт' }));

    expect(await screen.findByText('Аккаунт удалён')).toBeInTheDocument();
    expect(body).toEqual({ password: 'secret-password' });
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toBe('?accountDeleted=1');
  });

  it('asks for the email of a user without a password and keeps the button disabled while empty', async () => {
    let body: Record<string, unknown> | undefined;
    server.use(
      meAs(makeUser({ email: 'boris@example.com' })),
      accounts('github'),
      http.delete('*/api/me', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        server.use(meAsGuest());
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderWithProviders('/me/account');
    const dialog = await openDialog();

    expect(within(dialog).queryByLabelText('Пароль')).not.toBeInTheDocument();
    const confirm = within(dialog).getByRole('button', { name: 'Удалить аккаунт' });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText('Email'), 'boris@example.com');
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);

    expect(await screen.findByText('Аккаунт удалён')).toBeInTheDocument();
    expect(body).toEqual({ email: 'boris@example.com' });
  });

  it('keeps the dialog open and shows «Неверный пароль» under the field', async () => {
    server.use(
      meAs(makeUser()),
      accounts('credential'),
      http.delete('*/api/me', () =>
        HttpResponse.json(
          {
            statusCode: 400,
            error: 'Bad Request',
            message: 'x',
            code: 'DELETION_PASSWORD_INVALID',
          },
          { status: 400 },
        ),
      ),
    );
    renderWithProviders('/me/account');
    const dialog = await openDialog();
    await userEvent.type(within(dialog).getByLabelText('Пароль'), 'wrong');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Удалить аккаунт' }));

    expect(await within(dialog).findByText('Неверный пароль')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Пароль')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('offers to sign in again when the session is too old', async () => {
    let signedOut = false;
    server.use(
      meAs(makeUser({ email: 'boris@example.com' })),
      accounts('github'),
      http.delete('*/api/me', () =>
        HttpResponse.json(
          { statusCode: 403, error: 'Forbidden', message: 'x', code: 'DELETION_REAUTH_REQUIRED' },
          { status: 403 },
        ),
      ),
      http.post('*/api/auth/sign-out', () => {
        signedOut = true;
        server.use(meAsGuest());
        return HttpResponse.json({ success: true });
      }),
    );
    const { router } = renderWithProviders('/me/account');
    const dialog = await openDialog();
    await userEvent.type(within(dialog).getByLabelText('Email'), 'boris@example.com');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Удалить аккаунт' }));

    expect(
      await within(dialog).findByText('Войдите заново, чтобы удалить аккаунт'),
    ).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Войти заново' }));

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(signedOut).toBe(true);
    expect(router.state.location.search).toBe('?redirectTo=%2Fme%2Faccount');
  });

  it('shows the generic error for an unknown failure', async () => {
    server.use(
      meAs(makeUser()),
      accounts('credential'),
      http.delete('*/api/me', () => HttpResponse.json({ message: 'x' }, { status: 500 })),
    );
    renderWithProviders('/me/account');
    const dialog = await openDialog();
    await userEvent.type(within(dialog).getByLabelText('Пароль'), 'secret');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Удалить аккаунт' }));
    expect(
      await within(dialog).findByText('Не удалось удалить аккаунт. Попробуйте ещё раз'),
    ).toBeInTheDocument();
  });

  it('lists the organizations the user must hand over and keeps the dialog and the typed password', async () => {
    server.use(
      meAs(makeUser()),
      accounts('credential'),
      http.delete('*/api/me', () =>
        HttpResponse.json(
          {
            statusCode: 409,
            error: 'Conflict',
            message: 'Transfer ownership first',
            code: 'DELETION_SOLE_OWNER',
            details: { organizations: [{ name: 'Acme', slug: 'acme' }] },
          },
          { status: 409 },
        ),
      ),
    );
    renderWithProviders('/me/account');
    const dialog = await openDialog();
    await userEvent.type(within(dialog).getByLabelText('Пароль'), 'secret-password');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Удалить аккаунт' }));

    expect(
      await within(dialog).findByText('Сначала передайте владение в организациях'),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Acme' })).toHaveAttribute(
      'href',
      '/o/acme/settings/general',
    );
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Пароль')).toHaveValue('secret-password');
  });
});
