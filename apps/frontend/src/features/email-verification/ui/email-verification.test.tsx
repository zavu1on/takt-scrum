import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import { makeUser, meAs } from '@/test/users';

const BANNER = 'Email не подтверждён';

describe('email verification in the signed-in layout', () => {
  it('shows the banner with a resend button for an unverified email', async () => {
    server.use(meAs(makeUser({ emailVerified: false })));
    renderWithProviders('/onboarding');
    expect(await screen.findByText(BANNER)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Отправить письмо ещё раз' })).toBeInTheDocument();
  });

  it('does not show the banner for a verified email', async () => {
    server.use(meAs(makeUser({ emailVerified: true })));
    renderWithProviders('/onboarding');
    await screen.findByRole('heading', { name: 'Добро пожаловать, Анна!' });
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
  });

  it('resends the letter with the profile callback and confirms it', async () => {
    let body: Record<string, unknown> | undefined;
    server.use(
      meAs(makeUser({ emailVerified: false })),
      http.post('*/api/auth/send-verification-email', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ status: true });
      }),
    );
    renderWithProviders('/onboarding');
    await userEvent.click(await screen.findByRole('button', { name: 'Отправить письмо ещё раз' }));

    expect(await screen.findByText('Письмо отправлено на anna@example.com')).toBeInTheDocument();
    expect(body).toMatchObject({
      email: 'anna@example.com',
      callbackURL: '/me/profile?emailVerified=true',
    });
  });

  it('shows a server error when the resend fails', async () => {
    server.use(
      meAs(makeUser({ emailVerified: false })),
      http.post('*/api/auth/send-verification-email', () =>
        HttpResponse.json({ code: 'TOO_MANY_ATTEMPTS', message: 'x' }, { status: 429 }),
      ),
    );
    renderWithProviders('/onboarding');
    await userEvent.click(await screen.findByRole('button', { name: 'Отправить письмо ещё раз' }));
    expect(
      await screen.findByText('Слишком много попыток входа. Попробуйте позже'),
    ).toBeInTheDocument();
  });

  it('shows the success toast after following the link', async () => {
    server.use(meAs(makeUser({ emailVerified: true })));
    const { router } = renderWithProviders('/onboarding?emailVerified=true');
    expect(await screen.findByText('Email подтверждён')).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('shows the success toast once and clears the flag from the address', async () => {
    server.use(meAs(makeUser({ emailVerified: true })));
    const { router } = renderWithProviders('/onboarding?emailVerified=true&step=2');
    await screen.findByText('Email подтверждён');
    await waitFor(() => expect(router.state.location.search).toBe('?step=2'));
    expect(screen.getAllByText('Email подтверждён')).toHaveLength(1);
  });

  it('shows the failure toast instead of success when the link has an error', async () => {
    server.use(meAs(makeUser({ emailVerified: false })));
    const { router } = renderWithProviders('/onboarding?emailVerified=true&error=invalid_token');
    expect(
      await screen.findByText('Ссылка подтверждения недействительна или устарела'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Email подтверждён')).not.toBeInTheDocument();
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('shows no verification result without the emailVerified parameter', async () => {
    server.use(meAs(makeUser({ emailVerified: true })));
    renderWithProviders('/onboarding?error=account_already_linked_to_different_user');
    await screen.findByRole('heading', { name: 'Добро пожаловать, Анна!' });
    expect(screen.queryByText('Email подтверждён')).not.toBeInTheDocument();
    expect(
      screen.queryByText('Ссылка подтверждения недействительна или устарела'),
    ).not.toBeInTheDocument();
  });
});
