import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';

describe('removing the avatar', () => {
  it('asks for confirmation and then shows the initials in the section and in the menu', async () => {
    server.use(
      meAs(makeUser({ name: 'Анна', avatarUrl: '/api/avatars/old-id' })),
      http.delete('*/api/me/avatar', () => HttpResponse.json(makeUser({ name: 'Анна' }))),
    );
    const { container } = renderWithProviders('/me/profile');

    await userEvent.click(await screen.findByRole('button', { name: 'Удалить фото' }));
    expect(container.querySelector('img')).not.toBeNull();
    const dialog = await screen.findByRole('alertdialog', { name: 'Удалить фото?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    await vi.waitFor(() => expect(container.querySelector('img')).toBeNull());
    expect(screen.queryByRole('button', { name: 'Удалить фото' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: 'Анна' }).length).toBeGreaterThanOrEqual(2);
  });
});
