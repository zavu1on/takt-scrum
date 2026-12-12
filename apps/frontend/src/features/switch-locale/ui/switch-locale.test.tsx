import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import { meAsGuest } from '@/test/users';

describe('SwitchLocale', () => {
  it('switches the login page to English and sets the lang attribute', async () => {
    server.use(meAsGuest());
    renderWithProviders('/login');
    await screen.findByRole('heading', { name: 'Вход' });
    expect(document.documentElement).toHaveAttribute('lang', 'ru');

    await userEvent.click(screen.getByRole('radio', { name: 'English' }));

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('lang', 'en');
  });

  it('marks the current language in the switcher', async () => {
    server.use(meAsGuest());
    renderWithProviders('/login', { locale: 'en' });
    expect(await screen.findByRole('radio', { name: 'English' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Русский' })).not.toBeChecked();
  });

  it('keeps the choice after the page is rendered again', async () => {
    server.use(meAsGuest());
    const first = renderWithProviders('/login');
    await userEvent.click(await screen.findByRole('radio', { name: 'English' }));
    await screen.findByRole('heading', { name: 'Sign in' });
    first.unmount();

    renderWithProviders('/login', { locale: null });
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(localStorage.getItem('takt-locale')).toBe('en');
  });
});
