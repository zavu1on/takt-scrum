import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';

/** The bar is always in the DOM and is `inert` while there is nothing to save. */
const barIsOpen = () =>
  screen
    .getByText('Есть несохранённые изменения')
    .closest('[data-state]')
    ?.getAttribute('data-state') === 'open';

describe('saving the profile', () => {
  it('saves a new name, hides the bar and shows the name in the header menu', async () => {
    let body: unknown;
    server.use(
      meAs(makeUser({ name: 'Анна' })),
      http.patch('*/api/me', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(makeUser({ name: 'Анна Ковалёва' }));
      }),
    );
    renderWithProviders('/me/profile');

    const name = await screen.findByLabelText('Имя');
    expect(barIsOpen()).toBe(false);
    await userEvent.clear(name);
    await userEvent.type(name, 'Анна Ковалёва');
    expect(barIsOpen()).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Профиль сохранён')).toBeInTheDocument();
    expect(body).toEqual({ name: 'Анна Ковалёва' });
    expect(barIsOpen()).toBe(false);
    expect(screen.getByRole('button', { name: 'Анна Ковалёва' })).toBeInTheDocument();
  });

  it('returns the saved name when the change is cancelled', async () => {
    server.use(meAs(makeUser({ name: 'Анна' })));
    renderWithProviders('/me/profile');

    const name = await screen.findByLabelText('Имя');
    await userEvent.type(name, ' Ковалёва');
    await userEvent.click(screen.getByRole('button', { name: 'Отменить' }));

    expect(name).toHaveValue('Анна');
    expect(barIsOpen()).toBe(false);
  });

  it('asks for a name and blocks saving when the name is empty', async () => {
    server.use(meAs(makeUser({ name: 'Анна' })));
    renderWithProviders('/me/profile');

    const name = await screen.findByLabelText('Имя');
    await userEvent.clear(name);

    expect(await screen.findByText('Введите имя')).toBeInTheDocument();
    expect(name).toBeInvalid();
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
  });

  it('shows an error and keeps the bar when the server rejects the save', async () => {
    server.use(
      meAs(makeUser({ name: 'Анна' })),
      http.patch('*/api/me', () =>
        HttpResponse.json({ statusCode: 500, error: 'Error', message: 'x' }, { status: 500 }),
      ),
    );
    renderWithProviders('/me/profile');

    await userEvent.type(await screen.findByLabelText('Имя'), 'я');
    await userEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Не удалось сохранить профиль')).toBeInTheDocument();
    expect(barIsOpen()).toBe(true);
  });

  it('asks for confirmation before leaving with unsaved changes, and stays on refusal', async () => {
    server.use(meAs(makeUser({ name: 'Анна' })));
    const { router } = renderWithProviders('/me/profile');

    await userEvent.type(await screen.findByLabelText('Имя'), 'я');
    await userEvent.click(screen.getByRole('link', { name: 'Безопасность' }));

    const dialog = await screen.findByRole('alertdialog', { name: 'Уйти без сохранения?' });
    expect(router.state.location.pathname).toBe('/me/profile');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Остаться' }));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/me/profile');
    expect(screen.getByLabelText('Имя')).toHaveValue('Анная');
  });

  it('leaves the page when the user confirms', async () => {
    server.use(meAs(makeUser({ name: 'Анна' })));
    const { router } = renderWithProviders('/me/profile');

    await userEvent.type(await screen.findByLabelText('Имя'), 'я');
    await userEvent.click(screen.getByRole('link', { name: 'Безопасность' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Уйти' }));

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/me/security'));
  });
});
