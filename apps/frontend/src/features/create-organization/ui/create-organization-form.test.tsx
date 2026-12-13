import type { OrganizationResponse } from '@takt/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { CreateOrganizationForm } from '../index';

const created: OrganizationResponse = {
  id: '6f1c2a52-6a0e-4a3b-9d61-000000000099',
  name: 'Acme',
  slug: 'acme',
  logoUrl: null,
  timezone: 'Europe/Moscow',
  workingDays: [1, 2, 3, 4, 5],
  membersCanCreateProjects: true,
  role: 'owner',
};

function availability(taken: Record<string, string | null> = {}) {
  return http.get('*/api/organizations/slug-availability', ({ request }) => {
    const slug = new URL(request.url).searchParams.get('slug') ?? '';
    const suggestion = taken[slug];
    return HttpResponse.json(
      suggestion === undefined
        ? { slug, available: true, suggestion: null }
        : { slug, available: false, suggestion },
    );
  });
}

function setup(onCreated = vi.fn<(organization: OrganizationResponse) => void>()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <CreateOrganizationForm onCreated={onCreated} />
    </QueryClientProvider>,
  );
  return { onCreated, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

const pause = () => act(() => vi.advanceTimersByTimeAsync(300));

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => vi.useRealTimers());

describe('CreateOrganizationForm', () => {
  it('fills the address from the name and marks it as free', async () => {
    server.use(availability());
    const { user } = setup();
    await user.type(screen.getByLabelText('Название'), 'Acme');
    await pause();

    expect(screen.getByLabelText('Адрес')).toHaveValue('acme');
    expect(await screen.findByText('Адрес свободен')).toBeInTheDocument();
  });

  it('offers a free address when the proposed one is taken and applies it on click', async () => {
    server.use(availability({ acme: 'acme-2' }));
    const { user } = setup();
    await user.type(screen.getByLabelText('Название'), 'Acme');
    await pause();

    expect(await screen.findByText('Адрес acme занят')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Использовать acme-2' }));
    expect(screen.getByLabelText('Адрес')).toHaveValue('acme-2');
  });

  it('keeps the address typed by hand when the name changes', async () => {
    server.use(availability());
    const { user } = setup();
    await user.type(screen.getByLabelText('Название'), 'Acme');
    await user.clear(screen.getByLabelText('Адрес'));
    await user.type(screen.getByLabelText('Адрес'), 'acme-team');
    await user.type(screen.getByLabelText('Название'), ' Inc');

    expect(screen.getByLabelText('Адрес')).toHaveValue('acme-team');
  });

  it('creates the organization and reports it', async () => {
    let body: unknown;
    server.use(
      availability(),
      http.post('*/api/organizations', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(created, { status: 201 });
      }),
    );
    const { user, onCreated } = setup();
    await user.type(screen.getByLabelText('Название'), 'Acme');
    await pause();
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(created));
    expect(body).toEqual({ name: 'Acme', slug: 'acme' });
  });

  it('shows the address as taken when someone took it before the submit', async () => {
    server.use(
      availability(),
      http.post('*/api/organizations', () =>
        HttpResponse.json(
          { statusCode: 409, error: 'Conflict', message: 'Slug taken', code: 'SLUG_TAKEN' },
          { status: 409 },
        ),
      ),
    );
    const { user, onCreated } = setup();
    await user.type(screen.getByLabelText('Название'), 'Acme');
    await pause();
    await screen.findByText('Адрес свободен');
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    expect(await screen.findByText('Адрес acme занят')).toBeInTheDocument();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('asks for a name when it is empty', async () => {
    const { user, onCreated } = setup();
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    expect(await screen.findByText('Введите название')).toBeInTheDocument();
    expect(onCreated).not.toHaveBeenCalled();
  });
});
