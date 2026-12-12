import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import { makeUser, meAs } from '@/test/users';

describe('account section', () => {
  it('describes the consequences of the deletion', async () => {
    server.use(
      meAs(makeUser({ email: 'anna@example.com' })),
      http.get('*/api/auth/list-accounts', () =>
        HttpResponse.json([{ id: 'a', providerId: 'credential' }]),
      ),
    );
    renderWithProviders('/me/account');

    expect(await screen.findByText('Удаление аккаунта')).toBeInTheDocument();
    expect(
      screen.getByText('Адрес anna@example.com нельзя будет использовать для регистрации.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Удалить аккаунт' })).toBeInTheDocument();
  });
});
