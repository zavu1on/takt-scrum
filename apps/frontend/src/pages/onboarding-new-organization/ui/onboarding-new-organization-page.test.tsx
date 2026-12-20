import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { makeOrganizationItem } from '@/test/organizations';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });

function useApi(taken: Record<string, string> = {}) {
  let created = false;
  server.use(
    meAs(makeUser({ emailVerified: true })),
    http.get('*/api/organizations', () => HttpResponse.json(created ? [acme] : [])),
    http.get('*/api/organizations/slug-availability', ({ request }) => {
      const slug = new URL(request.url).searchParams.get('slug') ?? '';
      return HttpResponse.json(
        slug in taken
          ? { slug, available: false, suggestion: taken[slug] }
          : { slug, available: true, suggestion: null },
      );
    }),
    http.post('*/api/organizations', () => {
      created = true;
      return HttpResponse.json(
        {
          ...acme,
          timezone: 'Europe/Moscow',
          workingDays: [1, 2, 3, 4, 5],
          membersCanCreateProjects: true,
        },
        { status: 201 },
      );
    }),
    http.get('*/api/organizations/:id/members', () => HttpResponse.json([])),
  );
}

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => vi.useRealTimers());

const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

describe('OnboardingNewOrganizationPage', () => {
  it('shows step 1 with the name and address fields', async () => {
    useApi();
    renderWithProviders('/onboarding/new');
    expect(await screen.findByText('Шаг 1 из 3. Организация')).toBeInTheDocument();
    expect(screen.getByLabelText('Название')).toBeInTheDocument();
    expect(screen.getByLabelText('Адрес')).toBeInTheDocument();
  });

  it('proposes the address from the name', async () => {
    useApi();
    renderWithProviders('/onboarding/new');
    await user().type(await screen.findByLabelText('Название'), 'Acme');
    await act(() => vi.advanceTimersByTimeAsync(300));

    expect(screen.getByLabelText('Адрес')).toHaveValue('acme');
    expect(await screen.findByText('Адрес свободен')).toBeInTheDocument();
  });

  it('offers the next free address when the proposed one is taken', async () => {
    useApi({ acme: 'acme-2' });
    renderWithProviders('/onboarding/new');
    await user().type(await screen.findByLabelText('Название'), 'Acme');
    await act(() => vi.advanceTimersByTimeAsync(300));
    await screen.findByText('Адрес acme занят');
    await user().click(screen.getByRole('button', { name: 'Использовать acme-2' }));

    expect(screen.getByLabelText('Адрес')).toHaveValue('acme-2');
  });

  it('creates the organization and opens step 2 for it', async () => {
    useApi();
    const { router } = renderWithProviders('/onboarding/new');
    await user().type(await screen.findByLabelText('Название'), 'Acme');
    await user().click(screen.getByRole('button', { name: 'Создать' }));

    expect(await screen.findByText('Шаг 2 из 3. Коллеги')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/onboarding/new/acme/colleagues');
  });
});
