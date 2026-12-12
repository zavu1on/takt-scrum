import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs, meAsGuest } from '@/test/users';

describe('appearance of a signed-in user', () => {
  it('shows the language of the profile even when the browser has Russian chosen', async () => {
    localStorage.setItem('takt-locale', 'ru');
    server.use(meAs(makeUser({ locale: 'en' })));
    renderWithProviders('/me/profile', { locale: null });

    expect(await screen.findByRole('link', { name: 'Security' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Безопасность' })).not.toBeInTheDocument();
  });

  it('keeps the profile language on the sign-in page after signing out', async () => {
    localStorage.setItem('takt-locale', 'ru');
    server.use(
      meAs(makeUser({ name: 'Anna', locale: 'en' })),
      http.post('*/api/auth/sign-out', () => {
        server.use(meAsGuest());
        return HttpResponse.json({ success: true });
      }),
    );
    renderWithProviders('/me/profile', { locale: null });

    await userEvent.click(await screen.findByRole('button', { name: 'Anna' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Sign out' }));

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    // The language must not flip back to the one that was stored before the sign-in.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(localStorage.getItem('takt-locale')).toBe('en');
  });

  it('applies the theme of the profile and remembers it in the browser', async () => {
    server.use(meAs(makeUser({ theme: 'dark' })));
    renderWithProviders('/me/profile');

    await screen.findByLabelText('Имя');
    await waitFor(() => expect(document.documentElement).toHaveClass('dark'));
    expect(localStorage.getItem('takt-theme')).toBe('dark');
  });
});
