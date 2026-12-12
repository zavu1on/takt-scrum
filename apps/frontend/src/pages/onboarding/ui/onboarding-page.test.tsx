import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import { makeUser, meAs, meAsGuest } from '@/test/users';
import { OnboardingPage } from '../index';

describe('OnboardingPage', () => {
  it('greets the current user and links to the profile settings', async () => {
    server.use(meAs(makeUser({ name: 'Анна' })));
    renderWithProviders('/onboarding');
    expect(await screen.findByRole('heading', { name: 'Здравствуйте, Анна!' })).toBeInTheDocument();
    expect(screen.getByText('Скоро здесь появятся организации и проекты')).toBeInTheDocument();
    expect(screen.getByText('Заполните профиль')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Перейти в настройки/ })).toHaveAttribute(
      'href',
      '/me/profile',
    );
  });

  it('does not show the security block any more', async () => {
    server.use(meAs(makeUser()));
    renderWithProviders('/onboarding');
    await screen.findByRole('heading', { name: 'Здравствуйте, Анна!' });
    expect(screen.queryByRole('heading', { name: 'Безопасность' })).not.toBeInTheDocument();
  });

  it('shows skeletons and marks the page busy while the user loads', async () => {
    server.use(
      http.get('*/api/me', async () => {
        await new Promise((resolve) => setTimeout(resolve, 100));
        return HttpResponse.json(makeUser());
      }),
    );
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <OnboardingPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryByRole('heading', { name: /Здравствуйте/ })).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Здравствуйте, Анна!' })).toBeInTheDocument();
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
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
    await userEvent.click(await screen.findByRole('button', { name: 'Анна' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Выйти' }));
    await screen.findByRole('heading', { name: 'Вход' });

    // Sign-in is covered by the login page tests, so the second sign-in is simulated by the API returning Boris.
    server.use(meAs(makeUser({ id: '9b7e0c1d-5a1f-4c52-8f3e-2d9d6a7e1b22', name: 'Борис' })));
    await router.navigate('/onboarding');

    expect(
      await screen.findByRole('heading', { name: 'Здравствуйте, Борис!' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Анна/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Анна' })).not.toBeInTheDocument();
  });
});
