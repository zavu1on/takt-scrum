import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { ProfileSettings } from './profile-settings';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';

describe('profile section', () => {
  it('shows the profile with the offset of the time zone', async () => {
    server.use(meAs(makeUser({ name: 'Анна', timezone: 'Europe/Moscow' })));
    renderWithProviders('/me/profile');

    expect(await screen.findByLabelText('Имя')).toHaveValue('Анна');
    expect(screen.getByText('anna@example.com')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Изменить' })).toHaveAttribute('href', '/me/security');
    const zone = screen.getByRole('combobox', { name: 'Часовой пояс' });
    expect(zone).toHaveTextContent('Europe/Moscow');
    expect(zone).toHaveTextContent('UTC+03:00');
  });

  it('finds a time zone by the city name', async () => {
    server.use(meAs(makeUser()));
    renderWithProviders('/me/profile');

    await userEvent.click(await screen.findByRole('combobox', { name: 'Часовой пояс' }));
    await userEvent.type(screen.getByPlaceholderText('Поиск города или пояса'), 'tokyo');

    const list = screen.getByRole('listbox');
    expect(within(list).getAllByRole('option')).toHaveLength(1);
    expect(within(list).getByRole('option')).toHaveTextContent('Asia/Tokyo');
    expect(within(list).getByRole('option')).toHaveTextContent('UTC+09:00');
  });

  it('shows the empty state when no zone matches', async () => {
    server.use(meAs(makeUser()));
    renderWithProviders('/me/profile');

    await userEvent.click(await screen.findByRole('combobox', { name: 'Часовой пояс' }));
    await userEvent.type(screen.getByPlaceholderText('Поиск города или пояса'), 'zzzz');

    expect(await screen.findByText('Ничего не найдено')).toBeInTheDocument();
  });

  it('puts the browser time zone into the field', async () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
      timeZone: 'Asia/Yekaterinburg',
    } as Intl.ResolvedDateTimeFormatOptions);
    server.use(meAs(makeUser({ timezone: 'Europe/Moscow' })));
    renderWithProviders('/me/profile');

    await userEvent.click(await screen.findByRole('button', { name: 'Определить автоматически' }));

    expect(screen.getByRole('combobox', { name: 'Часовой пояс' })).toHaveTextContent(
      'Asia/Yekaterinburg',
    );
  });

  it('shows a skeleton while the profile loads', async () => {
    server.use(
      http.get('*/api/me', async () => {
        await new Promise((resolve) => setTimeout(resolve, 100));
        return HttpResponse.json(makeUser());
      }),
    );
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider
          router={createMemoryRouter([{ path: '/', element: <ProfileSettings /> }])}
        />
      </QueryClientProvider>,
    );

    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryByLabelText('Имя')).not.toBeInTheDocument();
    expect(await screen.findByLabelText('Имя')).toBeInTheDocument();
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
  });
});
