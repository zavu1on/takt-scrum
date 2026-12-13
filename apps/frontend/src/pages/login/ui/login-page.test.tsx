import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import { makeOrganizationItem, organizationsAre, visitsAccepted } from '@/test/organizations';
import { makeUser, meAs, meAsGuest } from '@/test/users';

interface SignInBody {
  email: string;
  password: string;
  rememberMe?: boolean;
}

function signInHandler(onBody?: (body: SignInBody) => void) {
  return http.post('*/api/auth/sign-in/email', async ({ request }) => {
    onBody?.((await request.json()) as SignInBody);
    server.use(meAs(makeUser()), organizationsAre([]));
    return HttpResponse.json({ token: 't', user: makeUser() });
  });
}

async function submit(password = 'password123') {
  await userEvent.type(await screen.findByLabelText('Email'), 'anna@example.com');
  await userEvent.type(screen.getByLabelText('Пароль'), password);
  await userEvent.click(screen.getByRole('button', { name: 'Войти' }));
}

function limited(seconds: number) {
  return http.post('*/api/auth/sign-in/email', () =>
    HttpResponse.json(
      { code: 'TOO_MANY_ATTEMPTS', message: 'x' },
      { status: 429, headers: { 'Retry-After': String(seconds) } },
    ),
  );
}

describe('LoginPage', () => {
  it('shows the notice after the account was deleted', async () => {
    server.use(meAsGuest());
    renderWithProviders('/login?accountDeleted=1');
    expect(await screen.findByText('Аккаунт удалён')).toBeInTheDocument();
  });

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
    expect(
      await screen.findByRole('heading', { name: 'Добро пожаловать, Анна!' }),
    ).toBeInTheDocument();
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
    await screen.findByRole('heading', { name: 'Добро пожаловать, Анна!' });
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

  it('shows the server error in English when the interface is English', async () => {
    server.use(
      meAsGuest(),
      http.post('*/api/auth/sign-in/email', () =>
        HttpResponse.json(
          { code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' },
          { status: 401 },
        ),
      ),
    );
    renderWithProviders('/login', { locale: 'en' });
    await userEvent.type(await screen.findByLabelText('Email'), 'anna@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'password123');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Invalid email or password')).toBeInTheDocument();
  });

  describe('attempt limit with the Retry-After header', () => {
    it.each([
      [60, 'Слишком много попыток входа. Попробуйте через 1 минуту'],
      [180, 'Слишком много попыток входа. Попробуйте через 3 минуты'],
      [900, 'Слишком много попыток входа. Попробуйте через 15 минут'],
      [61, 'Слишком много попыток входа. Попробуйте через 2 минуты'],
    ])('shows the Russian text for %i seconds', async (seconds, text) => {
      server.use(meAsGuest(), limited(seconds));
      renderWithProviders('/login');
      await submit();
      expect(await screen.findByText(text)).toBeInTheDocument();
    });

    it.each([
      [60, 'Too many sign-in attempts. Try again in 1 minute'],
      [900, 'Too many sign-in attempts. Try again in 15 minutes'],
    ])('shows the English text for %i seconds', async (seconds, text) => {
      server.use(meAsGuest(), limited(seconds));
      renderWithProviders('/login', { locale: 'en' });
      await userEvent.type(await screen.findByLabelText('Email'), 'anna@example.com');
      await userEvent.type(screen.getByLabelText('Password'), 'password123');
      await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
      expect(await screen.findByText(text)).toBeInTheDocument();
    });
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
    await screen.findByRole('heading', { name: 'Добро пожаловать, Анна!' });
    expect(router.state.location.pathname).toBe('/onboarding');
    expect(router.state.location.search).toBe('?tab=invites');
  });

  it('returns to a settings address inside an organization after sign-in', async () => {
    server.use(meAsGuest(), signInHandler());
    const { router } = renderWithProviders('/login?redirectTo=%2Fo%2Facme%2Fsettings%2Fmembers');
    await submit();
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/settings/members'));
  });

  it('opens the last organization after sign-in without a return address', async () => {
    server.use(
      meAsGuest(),
      http.post('*/api/auth/sign-in/email', () => {
        server.use(
          meAs(makeUser()),
          organizationsAre([
            makeOrganizationItem({ name: 'Beta', slug: 'beta' }),
            makeOrganizationItem({ name: 'Acme', slug: 'acme' }),
          ]),
          visitsAccepted(),
        );
        return HttpResponse.json({ token: 't', user: makeUser() });
      }),
    );
    const { router } = renderWithProviders('/login');
    await submit();
    expect(await screen.findByRole('heading', { name: 'Beta' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/beta');
  });

  it.each(['//evil.example', 'https://evil.example', '/\\evil.example'])(
    'ignores the external redirectTo %s',
    async (target) => {
      server.use(meAsGuest(), signInHandler());
      const { router } = renderWithProviders(`/login?redirectTo=${encodeURIComponent(target)}`);
      await submit();
      await screen.findByRole('heading', { name: 'Добро пожаловать, Анна!' });
      expect(router.state.location.pathname).toBe('/onboarding');
      expect(router.state.location.search).toBe('');
    },
  );

  describe('GitHub error in the query', () => {
    it.each([
      [
        'account_not_linked',
        'Аккаунт с этим email уже есть. Войдите по email и паролю, а затем привяжите GitHub в настройках безопасности',
      ],
      [
        'signup_disabled',
        'Этот аккаунт GitHub не привязан к Takt. Зарегистрируйтесь через GitHub на странице регистрации',
      ],
    ])('shows the text for %s', async (code, text) => {
      server.use(meAsGuest());
      renderWithProviders(`/login?error=${code}`);
      expect(await screen.findByRole('alert')).toHaveTextContent(text);
    });

    it('shows the general text for an unknown code', async () => {
      server.use(meAsGuest());
      renderWithProviders('/login?error=boom');
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Не удалось войти через GitHub. Попробуйте ещё раз',
      );
    });

    it('shows no error without the parameter', async () => {
      server.use(meAsGuest());
      renderWithProviders('/login');
      await screen.findByLabelText('Email');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('opens the password recovery page from the forgot password link', async () => {
    server.use(meAsGuest());
    const { router } = renderWithProviders('/login');
    await userEvent.click(await screen.findByRole('link', { name: 'Забыли пароль?' }));
    expect(
      await screen.findByRole('heading', { name: 'Восстановление пароля' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/forgot');
  });

  describe('after a password reset', () => {
    it('shows the confirmation with passwordReset=1', async () => {
      server.use(meAsGuest());
      renderWithProviders('/login?passwordReset=1');
      expect(await screen.findByRole('status')).toHaveTextContent(
        'Пароль изменён. Войдите с новым паролем',
      );
    });

    it('shows no confirmation without the parameter', async () => {
      server.use(meAsGuest());
      renderWithProviders('/login');
      await screen.findByLabelText('Email');
      expect(screen.queryByText('Пароль изменён. Войдите с новым паролем')).not.toBeInTheDocument();
    });
  });
});
