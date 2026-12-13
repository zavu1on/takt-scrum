import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import { makeUser, meAs, meAsGuest } from '@/test/users';

const TEXTS = {
  ru: { name: 'Имя', password: 'Пароль', submit: 'Зарегистрироваться' },
  en: { name: 'Name', password: 'Password', submit: 'Sign up' },
} as const;

describe('SignUpForm', () => {
  it.each(['ru', 'en'] as const)(
    'sends the interface language %s with the sign-up',
    async (locale) => {
      const texts = TEXTS[locale];
      let body: Record<string, unknown> | undefined;
      server.use(
        meAsGuest(),
        http.post('*/api/auth/sign-up/email', async ({ request }) => {
          body = (await request.json()) as Record<string, unknown>;
          server.use(meAs(makeUser()));
          return HttpResponse.json({ token: 't', user: makeUser() });
        }),
      );
      renderWithProviders('/signup', { locale });
      await userEvent.type(await screen.findByLabelText(texts.name), 'Анна');
      await userEvent.type(screen.getByLabelText('Email'), 'anna@example.com');
      await userEvent.type(screen.getByLabelText(texts.password), 'password123');
      await userEvent.click(screen.getByRole('button', { name: texts.submit }));

      await waitFor(() => expect(body).toBeDefined());
      expect(body).toMatchObject({
        locale,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
    },
  );
});
