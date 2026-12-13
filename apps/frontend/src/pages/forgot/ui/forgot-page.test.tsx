import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { meAsGuest } from '@/test/users';

const SENT_TEXT =
  'Если аккаунт с таким email существует, мы отправили на него ссылку для восстановления пароля';

describe('ForgotPage', () => {
  it('shows the same message after the request and sends the email in lower case', async () => {
    let body: { email: string } | undefined;
    server.use(
      meAsGuest(),
      http.post('*/api/auth/request-password-reset', async ({ request }) => {
        body = (await request.json()) as { email: string };
        return HttpResponse.json({ status: true });
      }),
    );
    renderWithProviders('/forgot');
    await userEvent.type(await screen.findByLabelText('Email'), ' Anna@Example.com ');
    await userEvent.click(screen.getByRole('button', { name: 'Отправить ссылку' }));
    expect(await screen.findByText(SENT_TEXT)).toBeInTheDocument();
    expect(body?.email).toBe('anna@example.com');
  });

  it('shows a field error and sends nothing for an invalid email', async () => {
    server.use(meAsGuest());
    renderWithProviders('/forgot');
    await userEvent.type(await screen.findByLabelText('Email'), 'not-an-email');
    await userEvent.click(screen.getByRole('button', { name: 'Отправить ссылку' }));
    expect(await screen.findByText('Введите корректный email')).toBeInTheDocument();
    expect(screen.queryByText(SENT_TEXT)).not.toBeInTheDocument();
  });

  it('shows the rate limit text on 429', async () => {
    server.use(
      meAsGuest(),
      http.post('*/api/auth/request-password-reset', () => {
        return HttpResponse.json({ code: 'TOO_MANY_ATTEMPTS', message: 'x' }, { status: 429 });
      }),
    );
    renderWithProviders('/forgot');
    await userEvent.type(await screen.findByLabelText('Email'), 'anna@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Отправить ссылку' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Слишком много попыток входа. Попробуйте позже',
    );
  });
});
