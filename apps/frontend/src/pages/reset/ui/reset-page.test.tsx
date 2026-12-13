import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { meAsGuest } from '@/test/users';

async function submit(password: string) {
  await userEvent.type(await screen.findByLabelText('Новый пароль'), password);
  await userEvent.click(screen.getByRole('button', { name: 'Сохранить пароль' }));
}

describe('ResetPage', () => {
  it('sends the token and the new password, then opens login with the confirmation', async () => {
    let body: { newPassword: string; token: string } | undefined;
    server.use(
      meAsGuest(),
      http.post('*/api/auth/reset-password', async ({ request }) => {
        body = (await request.json()) as { newPassword: string; token: string };
        return HttpResponse.json({ status: true });
      }),
    );
    const { router } = renderWithProviders('/reset/abc123');
    await submit('new-password-1');
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Пароль изменён. Войдите с новым паролем',
    );
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toBe('?passwordReset=1');
    expect(body).toEqual({ newPassword: 'new-password-1', token: 'abc123' });
  });

  it('shows the length error under the field and sends nothing for 5 characters', async () => {
    let called = false;
    server.use(
      meAsGuest(),
      http.post('*/api/auth/reset-password', () => {
        called = true;
        return HttpResponse.json({ status: true });
      }),
    );
    renderWithProviders('/reset/abc123');
    await submit('12345');
    expect(await screen.findByText('Пароль должен быть не короче 8 символов')).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('shows the invalid link text with a link to /forgot on INVALID_TOKEN', async () => {
    server.use(
      meAsGuest(),
      http.post('*/api/auth/reset-password', () =>
        HttpResponse.json({ code: 'INVALID_TOKEN', message: 'Invalid token' }, { status: 400 }),
      ),
    );
    renderWithProviders('/reset/expired');
    await submit('new-password-1');
    expect(await screen.findByText('Ссылка недействительна или устарела')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Запросить новую ссылку' })).toHaveAttribute(
      'href',
      '/forgot',
    );
  });
});
