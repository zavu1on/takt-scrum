import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import { makeUser, meAs, meAsGuest } from '@/test/users';

describe('OnboardingPage', () => {
  it('shows the current user and a sign-out button', async () => {
    server.use(meAs(makeUser({ name: 'Анна' })));
    renderWithProviders('/onboarding');
    expect(await screen.findByText('Вы вошли как Анна')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Выйти' })).toBeInTheDocument();
  });

  it('signs out, opens login and keeps guarding onboarding', async () => {
    let signOutCalls = 0;
    server.use(
      meAs(makeUser()),
      http.post('*/api/auth/sign-out', () => {
        signOutCalls += 1;
        server.use(meAsGuest());
        return HttpResponse.json({ success: true });
      }),
    );
    const { router } = renderWithProviders('/onboarding');
    await userEvent.click(await screen.findByRole('button', { name: 'Выйти' }));

    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();
    expect(signOutCalls).toBe(1);
    expect(router.state.location.pathname).toBe('/login');

    await router.navigate('/onboarding');
    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?redirectTo=%2Fonboarding');
  });

  it('does not show the previous user after another user signs in', async () => {
    server.use(
      meAs(makeUser({ name: 'Анна' })),
      http.post('*/api/auth/sign-out', () => {
        server.use(meAsGuest());
        return HttpResponse.json({ success: true });
      }),
    );
    const { router } = renderWithProviders('/onboarding');
    await userEvent.click(await screen.findByRole('button', { name: 'Выйти' }));
    await screen.findByRole('heading', { name: 'Вход' });

    // The sign-in form comes later, so the second sign-in is simulated by the API now returning Boris.
    server.use(meAs(makeUser({ id: '9b7e0c1d-5a1f-4c52-8f3e-2d9d6a7e1b22', name: 'Борис' })));
    await router.navigate('/onboarding');

    expect(await screen.findByText('Вы вошли как Борис')).toBeInTheDocument();
    expect(screen.queryByText(/Анна/)).not.toBeInTheDocument();
  });
});
