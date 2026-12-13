import { server } from '@/test/server';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/render';
import { meAsGuest } from '@/test/users';

describe('GuestLayout', () => {
  it('shows the brand panel with the tagline next to the form', async () => {
    server.use(meAsGuest());
    renderWithProviders('/login');
    const panel = await screen.findByRole('complementary');
    expect(within(panel).getByText('Ритм вашей команды')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Вход' })).toBeInTheDocument();
  });

  it('keeps the language switcher and the theme button on every guest page', async () => {
    server.use(meAsGuest());
    renderWithProviders('/signup');
    await screen.findByRole('heading', { name: 'Регистрация' });
    expect(screen.getByRole('radiogroup', { name: 'Язык' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /тема/i })).toBeInTheDocument();
  });

  it('shows the account deleted message above the login form', async () => {
    server.use(meAsGuest());
    renderWithProviders('/login?accountDeleted=1');
    expect(await screen.findByText('Аккаунт удалён')).toBeInTheDocument();
  });

  it('shows the password changed message above the login form', async () => {
    server.use(meAsGuest());
    renderWithProviders('/login?passwordReset=1');
    expect(await screen.findByText('Пароль изменён. Войдите с новым паролем')).toBeInTheDocument();
  });

  it('shows no notices on a plain login page', async () => {
    server.use(meAsGuest());
    renderWithProviders('/login');
    await screen.findByRole('heading', { name: 'Вход' });
    expect(screen.queryByText('Аккаунт удалён')).not.toBeInTheDocument();
  });
});
