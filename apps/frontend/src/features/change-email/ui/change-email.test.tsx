import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import { makeUser, meAs } from '@/test/users';

async function openForm() {
  const row = await screen.findByRole('group', { name: 'Email' });
  await userEvent.click(within(row).getByRole('button', { name: 'Изменить' }));
}

describe('change email in the security block', () => {
  it('requests the change and asks to check the mail', async () => {
    let body: Record<string, unknown> | undefined;
    server.use(
      meAs(makeUser()),
      http.post('*/api/auth/change-email', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ status: true });
      }),
    );
    renderWithProviders('/me/security');
    await openForm();
    await userEvent.type(await screen.findByLabelText('Новый email'), 'New@Example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Отправить ссылку' }));

    expect(
      await screen.findByText('Проверьте почту, чтобы подтвердить смену email'),
    ).toBeInTheDocument();
    expect(body).toMatchObject({ newEmail: 'new@example.com', callbackURL: '/me/security' });
  });

  it('rejects an invalid email without sending a request', async () => {
    let calls = 0;
    server.use(
      meAs(makeUser()),
      http.post('*/api/auth/change-email', () => {
        calls += 1;
        return HttpResponse.json({});
      }),
    );
    renderWithProviders('/me/security');
    await openForm();
    await userEvent.type(await screen.findByLabelText('Новый email'), 'nope');
    await userEvent.click(screen.getByRole('button', { name: 'Отправить ссылку' }));
    expect(await screen.findByText('Введите корректный email')).toBeInTheDocument();
    expect(calls).toBe(0);
  });

  it('shows the server error text when the request fails', async () => {
    server.use(
      meAs(makeUser()),
      http.post('*/api/auth/change-email', () =>
        HttpResponse.json({ code: 'TOO_MANY_ATTEMPTS', message: 'x' }, { status: 429 }),
      ),
    );
    renderWithProviders('/me/security');
    await openForm();
    await userEvent.type(await screen.findByLabelText('Новый email'), 'new@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Отправить ссылку' }));
    expect(
      await screen.findByText('Слишком много попыток входа. Попробуйте позже'),
    ).toBeInTheDocument();
  });
});
