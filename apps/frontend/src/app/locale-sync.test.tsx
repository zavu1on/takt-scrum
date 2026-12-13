import { screen, waitFor } from '@testing-library/react';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import { makeUser, meAs, meAsGuest } from '@/test/users';

function setBrowserLanguages(languages: string[]) {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
}

describe('LocaleSync', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.lang = 'ru';
  });

  it('shows a guest the first supported browser language when nothing was chosen', async () => {
    setBrowserLanguages(['en-US', 'de']);
    server.use(meAsGuest());
    renderWithProviders('/login', { locale: null });
    await waitFor(() => expect(document.documentElement).toHaveAttribute('lang', 'en'));
    expect(localStorage.getItem('takt-locale')).toBe('en');
  });

  it('falls back to Russian when the browser reports only an unsupported language', async () => {
    setBrowserLanguages(['de']);
    server.use(meAsGuest());
    renderWithProviders('/login', { locale: null });
    await screen.findByRole('heading', { name: 'Вход' });
    expect(document.documentElement).toHaveAttribute('lang', 'ru');
    expect(localStorage.getItem('takt-locale')).toBe('ru');
  });

  it('keeps the language the guest chose earlier over the browser language', async () => {
    setBrowserLanguages(['en-US']);
    localStorage.setItem('takt-locale', 'ru');
    server.use(meAsGuest());
    renderWithProviders('/login', { locale: null });
    await screen.findByRole('heading', { name: 'Вход' });
    expect(document.documentElement).toHaveAttribute('lang', 'ru');
  });

  it('uses the profile language of a signed-in user', async () => {
    server.use(meAs(makeUser({ locale: 'en' })));
    renderWithProviders('/onboarding', { locale: 'ru' });
    await waitFor(() => expect(document.documentElement).toHaveAttribute('lang', 'en'));
    expect(localStorage.getItem('takt-locale')).toBe('en');
  });
});
