import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import { makeUser, meAs } from '@/test/users';

const accounts = (...providerIds: string[]) =>
  http.get('*/api/auth/list-accounts', () =>
    HttpResponse.json(providerIds.map((providerId, i) => ({ id: `a${i}`, providerId }))),
  );

async function fill(current: string, next: string) {
  const row = await screen.findByRole('group', { name: 'Пароль' });
  await userEvent.click(await within(row).findByRole('button', { name: 'Изменить' }));
  await userEvent.type(await screen.findByLabelText('Текущий пароль'), current);
  await userEvent.type(screen.getByLabelText('Новый пароль'), next);
  await userEvent.click(screen.getByRole('button', { name: 'Сменить пароль' }));
}

describe('change password in the security block', () => {
  it('changes the password and confirms it', async () => {
    let body: Record<string, unknown> | undefined;
    server.use(
      meAs(makeUser()),
      accounts('credential'),
      http.post('*/api/auth/change-password', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ token: 't', user: makeUser() });
      }),
    );
    renderWithProviders('/me/security');
    await fill('old-password', 'new-password-1');

    expect(await screen.findByText('Пароль изменён')).toBeInTheDocument();
    expect(body).toMatchObject({ currentPassword: 'old-password', newPassword: 'new-password-1' });
    // The form collapses and forgets what was typed.
    expect(screen.getByLabelText('Текущий пароль')).toHaveValue('');
  });

  it('shows the wrong current password error', async () => {
    server.use(
      meAs(makeUser()),
      accounts('credential'),
      http.post('*/api/auth/change-password', () =>
        HttpResponse.json({ code: 'INVALID_PASSWORD', message: 'x' }, { status: 400 }),
      ),
    );
    renderWithProviders('/me/security');
    await fill('wrong-password', 'new-password-1');
    expect(await screen.findByText('Неверный текущий пароль')).toBeInTheDocument();
    expect(screen.queryByText('Пароль изменён')).not.toBeInTheDocument();
  });

  it('validates the new password length without sending a request', async () => {
    let calls = 0;
    server.use(
      meAs(makeUser()),
      accounts('credential'),
      http.post('*/api/auth/change-password', () => {
        calls += 1;
        return HttpResponse.json({});
      }),
    );
    renderWithProviders('/me/security');
    await fill('old-password', '123');
    expect(await screen.findByText('Пароль должен быть не короче 8 символов')).toBeInTheDocument();
    expect(calls).toBe(0);
  });

  it('offers to set a password for a user without one', async () => {
    let body: Record<string, unknown> | undefined;
    server.use(
      meAs(makeUser({ email: 'boris@example.com', name: 'Борис' })),
      accounts('github'),
      http.post('*/api/auth/request-password-reset', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ status: true });
      }),
    );
    renderWithProviders('/me/security');
    await userEvent.click(await screen.findByRole('button', { name: 'Задать пароль' }));

    expect(await screen.findByText('Письмо отправлено на boris@example.com')).toBeInTheDocument();
    expect(body).toMatchObject({ email: 'boris@example.com', redirectTo: '/reset' });
    expect(screen.queryByLabelText('Текущий пароль')).not.toBeInTheDocument();
  });

  it('shows the server error when setting a password fails', async () => {
    server.use(
      meAs(makeUser()),
      accounts('github'),
      http.post('*/api/auth/request-password-reset', () =>
        HttpResponse.json({ code: 'TOO_MANY_ATTEMPTS', message: 'x' }, { status: 429 }),
      ),
    );
    renderWithProviders('/me/security');
    await userEvent.click(await screen.findByRole('button', { name: 'Задать пароль' }));
    expect(
      await screen.findByText('Слишком много попыток входа. Попробуйте позже'),
    ).toBeInTheDocument();
  });
});
