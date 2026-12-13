import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';

/** Echoes the changes back, like the real `PATCH /api/me`. */
function patchMe(user: ReturnType<typeof makeUser>, bodies: unknown[] = []) {
  return http.patch('*/api/me', async ({ request }) => {
    const body = (await request.json()) as Partial<typeof user>;
    bodies.push(body);
    return HttpResponse.json({ ...user, ...body });
  });
}

describe('appearance section', () => {
  it('applies the dark theme at once and saves it in the profile', async () => {
    const bodies: unknown[] = [];
    const user = makeUser({ theme: 'system' });
    server.use(meAs(user), patchMe(user, bodies));
    renderWithProviders('/me/appearance');

    expect(await screen.findByRole('radio', { name: 'Как в системе' })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: 'Тёмная' }));

    expect(document.documentElement).toHaveClass('dark');
    expect(screen.getByRole('radio', { name: 'Тёмная' })).toBeChecked();
    await vi.waitFor(() => expect(bodies).toEqual([{ theme: 'dark' }]));
  });

  it('switches to English at once and saves the language', async () => {
    const bodies: unknown[] = [];
    const user = makeUser({ locale: 'ru' });
    server.use(meAs(user), patchMe(user, bodies));
    renderWithProviders('/me/appearance');

    await userEvent.click(await screen.findByRole('radio', { name: 'English' }));

    expect(await screen.findByRole('radio', { name: 'Dark' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Appearance' })).toBeInTheDocument();
    await vi.waitFor(() => expect(bodies).toEqual([{ locale: 'en' }]));
  });

  it('returns the old theme and tells about it when the server refuses', async () => {
    server.use(
      meAs(makeUser({ theme: 'system' })),
      http.patch('*/api/me', () =>
        HttpResponse.json({ statusCode: 500, error: 'Error', message: 'x' }, { status: 500 }),
      ),
    );
    renderWithProviders('/me/appearance');

    await userEvent.click(await screen.findByRole('radio', { name: 'Тёмная' }));

    expect(await screen.findByText('Не удалось сохранить настройку')).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(screen.getByRole('radio', { name: 'Как в системе' })).toBeChecked(),
    );
    expect(document.documentElement).not.toHaveClass('dark');
  });

  it('switches back to Russian from English', async () => {
    const bodies: unknown[] = [];
    const user = makeUser({ locale: 'en' });
    server.use(meAs(user), patchMe(user, bodies));
    renderWithProviders('/me/appearance', { locale: 'en' });

    await userEvent.click(await screen.findByRole('radio', { name: 'Русский' }));

    expect(await screen.findByRole('radio', { name: 'Тёмная' })).toBeInTheDocument();
    await vi.waitFor(() => expect(bodies).toEqual([{ locale: 'ru' }]));
  });
});
