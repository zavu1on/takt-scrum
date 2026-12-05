import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import { makeUser, meAs, meAsGuest } from '@/test/users';

interface SignInBody {
  email: string;
  password: string;
  rememberMe?: boolean;
}

function signInHandler(onBody?: (body: SignInBody) => void) {
  return http.post('*/api/auth/sign-in/email', async ({ request }) => {
    onBody?.((await request.json()) as SignInBody);
    server.use(meAs(makeUser()));
    return HttpResponse.json({ token: 't', user: makeUser() });
  });
}

async function submit(password = 'password123') {
  await userEvent.type(await screen.findByLabelText('Email'), 'anna@example.com');
  await userEvent.type(screen.getByLabelText('Пароль'), password);
  await userEvent.click(screen.getByRole('button', { name: 'Войти' }));
}

describe('LoginPage', () => {
  it('has the remember me checkbox unchecked by default', async () => {
    server.use(meAsGuest());
    renderWithProviders('/login');
    expect(await screen.findByRole('checkbox', { name: 'Запомнить меня' })).not.toBeChecked();
  });

  it('explicitly sends rememberMe false when the checkbox is untouched', async () => {
    let body: SignInBody | undefined;
    server.use(
      meAsGuest(),
      signInHandler((b) => (body = b)),
    );
    renderWithProviders('/login');
    await submit();
    expect(await screen.findByText('Вы вошли как Анна')).toBeInTheDocument();
    expect(body).toMatchObject({
      email: 'anna@example.com',
      password: 'password123',
      rememberMe: false,
    });
  });

  it('sends rememberMe true when the checkbox is checked', async () => {
    let body: SignInBody | undefined;
    server.use(
      meAsGuest(),
      signInHandler((b) => (body = b)),
    );
    renderWithProviders('/login');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Запомнить меня' }));
    await submit();
    await screen.findByText('Вы вошли как Анна');
    expect(body?.rememberMe).toBe(true);
  });

  it('shows a message for wrong credentials', async () => {
    server.use(
      meAsGuest(),
      http.post('*/api/auth/sign-in/email', () =>
        HttpResponse.json(
          { code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' },
          { status: 401 },
        ),
      ),
    );
    renderWithProviders('/login');
    await submit();
    expect(await screen.findByText('Неверный email или пароль')).toBeInTheDocument();
  });

  it('shows a message when attempts are exhausted', async () => {
    server.use(
      meAsGuest(),
      http.post('*/api/auth/sign-in/email', () =>
        HttpResponse.json({ code: 'TOO_MANY_ATTEMPTS', message: 'x' }, { status: 429 }),
      ),
    );
    renderWithProviders('/login');
    await submit();
    expect(
      await screen.findByText('Слишком много попыток входа. Попробуйте позже'),
    ).toBeInTheDocument();
  });

  it('toggles password visibility', async () => {
    server.use(meAsGuest());
    renderWithProviders('/login');
    const password = await screen.findByLabelText('Пароль');
    await userEvent.click(screen.getByRole('button', { name: 'Показать пароль' }));
    expect(password).toHaveAttribute('type', 'text');
  });

  it('returns to the original address after sign-in', async () => {
    server.use(meAsGuest(), signInHandler());
    const { router } = renderWithProviders('/login?redirectTo=%2Fonboarding%3Ftab%3Dinvites');
    await submit();
    await screen.findByText('Вы вошли как Анна');
    expect(router.state.location.pathname).toBe('/onboarding');
    expect(router.state.location.search).toBe('?tab=invites');
  });

  it.each(['//evil.example', 'https://evil.example', '/\\evil.example'])(
    'ignores the external redirectTo %s',
    async (target) => {
      server.use(meAsGuest(), signInHandler());
      const { router } = renderWithProviders(`/login?redirectTo=${encodeURIComponent(target)}`);
      await submit();
      await screen.findByText('Вы вошли как Анна');
      expect(router.state.location.pathname).toBe('/onboarding');
      expect(router.state.location.search).toBe('');
    },
  );
});
