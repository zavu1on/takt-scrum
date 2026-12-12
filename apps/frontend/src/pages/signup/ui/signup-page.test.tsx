import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import { invitationPreviewIs, makeInvitationPreview } from '@/test/invitations';
import { makeOrganizationItem, organizationsAre, visitsAccepted } from '@/test/organizations';
import { makeUser, meAs, meAsGuest } from '@/test/users';

async function fillForm(password = 'password123') {
  await userEvent.type(await screen.findByLabelText('Имя'), 'Анна');
  await userEvent.type(screen.getByLabelText('Email'), 'Anna@Example.com');
  await userEvent.type(screen.getByLabelText('Пароль'), password);
}

const acceptAs = (slug: string) =>
  http.post('*/api/invitations/tok-1/accept', () =>
    HttpResponse.json({
      ...makeOrganizationItem({ name: 'Acme', slug, role: 'member' }),
      timezone: 'Europe/Moscow',
      workingDays: [1, 2, 3, 4, 5],
      membersCanCreateProjects: true,
    }),
  );

describe('SignupPage', () => {
  it('submits name, email, password and browser time zone, then opens onboarding', async () => {
    let body: unknown;
    server.use(
      meAsGuest(),
      http.post('*/api/auth/sign-up/email', async ({ request }) => {
        body = await request.json();
        server.use(meAs(makeUser()));
        return HttpResponse.json({ token: 't', user: makeUser() });
      }),
    );
    const { router } = renderWithProviders('/signup');
    await fillForm();
    await userEvent.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));

    expect(
      await screen.findByRole('heading', { name: 'Добро пожаловать, Анна!' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/onboarding');
    expect(body).toMatchObject({
      name: 'Анна',
      email: 'anna@example.com',
      password: 'password123',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      callbackURL: '/me/profile?emailVerified=true',
    });
  });

  it('shows the password length error under the field and sends nothing', async () => {
    let calls = 0;
    server.use(
      meAsGuest(),
      http.post('*/api/auth/sign-up/email', () => {
        calls += 1;
        return HttpResponse.json({});
      }),
    );
    renderWithProviders('/signup');
    await fillForm('12345');
    await userEvent.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));

    const password = screen.getByLabelText('Пароль');
    const error = await screen.findByText('Пароль должен быть не короче 8 символов');
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(password.getAttribute('aria-describedby')).toContain(error.id);
    expect(calls).toBe(0);
  });

  it('puts the password length requirement in the placeholder', async () => {
    server.use(meAsGuest());
    renderWithProviders('/signup');
    expect(await screen.findByLabelText('Пароль')).toHaveAttribute(
      'placeholder',
      'Не короче 8 символов',
    );
  });

  it('shows a readable message when the email is taken', async () => {
    server.use(
      meAsGuest(),
      http.post('*/api/auth/sign-up/email', () =>
        HttpResponse.json(
          { code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL', message: 'User already exists' },
          { status: 422 },
        ),
      ),
    );
    renderWithProviders('/signup');
    await fillForm();
    await userEvent.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));
    expect(
      await screen.findByText('Пользователь с таким email уже зарегистрирован'),
    ).toBeInTheDocument();
  });

  it('shows a generic message for other server errors', async () => {
    server.use(
      meAsGuest(),
      http.post('*/api/auth/sign-up/email', () =>
        HttpResponse.json({ code: 'INVALID_NAME', message: 'x' }, { status: 400 }),
      ),
    );
    renderWithProviders('/signup');
    await fillForm();
    await userEvent.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));
    expect(
      await screen.findByText('Не удалось выполнить запрос. Попробуйте ещё раз'),
    ).toBeInTheDocument();
  });

  it('toggles password visibility', async () => {
    server.use(meAsGuest());
    renderWithProviders('/signup');
    const password = await screen.findByLabelText('Пароль');
    await userEvent.type(password, 'password123');
    await userEvent.click(screen.getByRole('button', { name: 'Показать пароль' }));
    expect(password).toHaveAttribute('type', 'text');
    await userEvent.click(screen.getByRole('button', { name: 'Скрыть пароль' }));
    expect(password).toHaveAttribute('type', 'password');
  });

  it('disables the submit button while the request is pending', async () => {
    server.use(
      meAsGuest(),
      http.post('*/api/auth/sign-up/email', async () => {
        await delay(300);
        server.use(meAs(makeUser()));
        return HttpResponse.json({ token: 't', user: makeUser() });
      }),
    );
    renderWithProviders('/signup');
    await fillForm();
    await userEvent.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Зарегистрироваться' })).toBeDisabled(),
    );
    expect(
      await screen.findByRole('heading', { name: 'Добро пожаловать, Анна!' }),
    ).toBeInTheDocument();
  });

  describe('GitHub error in the query', () => {
    it.each([
      [
        'email_not_found',
        'GitHub не передал подтверждённый email. Подтвердите email на GitHub и попробуйте снова',
      ],
      [
        'email_not_verified',
        'GitHub не передал подтверждённый email. Подтвердите email на GitHub и попробуйте снова',
      ],
    ])('shows the text for %s', async (code, text) => {
      server.use(meAsGuest());
      renderWithProviders(`/signup?error=${code}`);
      expect(await screen.findByRole('alert')).toHaveTextContent(text);
    });

    it('shows the general text for an unknown code', async () => {
      server.use(meAsGuest());
      renderWithProviders('/signup?error=boom');
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Не удалось войти через GitHub. Попробуйте ещё раз',
      );
    });

    it('shows no error without the parameter', async () => {
      server.use(meAsGuest());
      renderWithProviders('/signup');
      await screen.findByLabelText('Email');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('with an invitation', () => {
    it('fills the invited email, locks it, then accepts the invitation and opens the organization', async () => {
      let body: Record<string, unknown> | undefined;
      server.use(
        meAsGuest(),
        invitationPreviewIs(makeInvitationPreview({ email: 'vera@example.com' })),
        http.post('*/api/auth/sign-up/email', async ({ request }) => {
          body = (await request.json()) as Record<string, unknown>;
          server.use(meAs(makeUser({ email: 'vera@example.com' })));
          return HttpResponse.json({ token: 't', user: makeUser() });
        }),
        acceptAs('acme'),
        organizationsAre([makeOrganizationItem({ name: 'Acme', slug: 'acme', role: 'member' })]),
        visitsAccepted(),
      );
      const { router } = renderWithProviders('/signup?invite=tok-1');

      await userEvent.type(await screen.findByLabelText('Имя'), 'Вера');
      const email = screen.getByLabelText('Email');
      await waitFor(() => expect(email).toHaveValue('vera@example.com'));
      expect(email).toHaveAttribute('readonly');
      await userEvent.type(screen.getByLabelText('Пароль'), 'password123');
      await userEvent.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));

      expect(await screen.findByRole('heading', { name: 'Acme' })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/o/acme');
      expect(body).toMatchObject({ email: 'vera@example.com' });
    });

    it('opens the organization even though the refetched invitation is already accepted', async () => {
      let accepted = false;
      const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme', role: 'member' });
      server.use(
        meAsGuest(),
        http.get('*/api/invitations', () =>
          HttpResponse.json(
            makeInvitationPreview({
              email: 'vera@example.com',
              status: accepted ? 'accepted' : 'pending',
            }),
          ),
        ),
        http.post('*/api/auth/sign-up/email', () => {
          server.use(meAs(makeUser({ email: 'vera@example.com' })));
          return HttpResponse.json({ token: 't', user: makeUser() });
        }),
        http.post('*/api/invitations/tok-1/accept', () => {
          accepted = true;
          return HttpResponse.json({
            ...acme,
            timezone: 'Europe/Moscow',
            workingDays: [1, 2, 3, 4, 5],
            membersCanCreateProjects: true,
          });
        }),
        http.get('*/api/organizations', () => HttpResponse.json(accepted ? [acme] : [])),
        visitsAccepted(),
      );
      const { router } = renderWithProviders('/signup?invite=tok-1');

      await userEvent.type(await screen.findByLabelText('Имя'), 'Вера');
      await userEvent.type(screen.getByLabelText('Пароль'), 'password123');
      await userEvent.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));

      expect(await screen.findByRole('heading', { name: 'Acme' })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/o/acme');
    });

    it('opens the invitation page when the invitation cannot be accepted', async () => {
      server.use(
        meAsGuest(),
        invitationPreviewIs(makeInvitationPreview({ email: 'vera@example.com' })),
        http.post('*/api/auth/sign-up/email', () => {
          server.use(meAs(makeUser({ email: 'vera@example.com' })));
          return HttpResponse.json({ token: 't', user: makeUser() });
        }),
        http.post('*/api/invitations/tok-1/accept', () =>
          HttpResponse.json(
            {
              statusCode: 410,
              error: 'Gone',
              message: 'Expired',
              code: 'INVITATION_EXPIRED',
            },
            { status: 410 },
          ),
        ),
      );
      const { router } = renderWithProviders('/signup?invite=tok-1');

      await userEvent.type(await screen.findByLabelText('Имя'), 'Вера');
      await userEvent.type(screen.getByLabelText('Пароль'), 'password123');
      await userEvent.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));

      await waitFor(() => expect(router.state.location.pathname).toBe('/invite/tok-1'));
    });

    it('returns from GitHub sign-up to the invitation page', async () => {
      let body: Record<string, unknown> | undefined;
      server.use(
        meAsGuest(),
        invitationPreviewIs(makeInvitationPreview()),
        http.get('*/api/auth-providers', () => HttpResponse.json({ github: true })),
        http.post('*/api/auth/sign-in/social', async ({ request }) => {
          body = (await request.json()) as Record<string, unknown>;
          return HttpResponse.json({ url: 'http://localhost/github', redirect: false });
        }),
      );
      renderWithProviders('/signup?invite=tok-1');
      await userEvent.click(
        await screen.findByRole('button', { name: 'Зарегистрироваться через GitHub' }),
      );

      await waitFor(() =>
        expect(body).toMatchObject({
          callbackURL: '/invite/tok-1',
          newUserCallbackURL: '/invite/tok-1',
        }),
      );
    });
  });
});
