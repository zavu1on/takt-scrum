import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { incomingInvitationsAre, makeIncomingInvitation } from '@/test/invitations';
import { makeOrganizationItem, organizationsAre, visitsAccepted } from '@/test/organizations';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs, meAsGuest } from '@/test/users';
import { OnboardingPage } from '../index';

const verifiedAnna = () => meAs(makeUser({ name: 'Анна', emailVerified: true }));

describe('OnboardingPage', () => {
  it('welcomes a new user without invitations and offers to create an organization', async () => {
    server.use(verifiedAnna(), organizationsAre([]), incomingInvitationsAre([]));
    renderWithProviders('/onboarding');

    expect(
      await screen.findByRole('heading', { name: 'Добро пожаловать, Анна!' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Создать организацию' })).toHaveAttribute(
      'href',
      '/onboarding/new',
    );
    expect(await screen.findByText(/Приглашений пока нет/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Ваши организации' })).not.toBeInTheDocument();
  });

  it('opens the organization after the user accepts its invitation', async () => {
    const invitation = makeIncomingInvitation({ organization: { name: 'Acme', slug: 'acme' } });
    const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme', role: 'member' });
    let joined = false;
    server.use(
      meAs(makeUser({ name: 'Вера', emailVerified: true })),
      http.get('*/api/organizations', () => HttpResponse.json(joined ? [acme] : [])),
      http.get('*/api/organizations/:id/members', () => HttpResponse.json([])),
      incomingInvitationsAre([invitation]),
      http.post(`*/api/me/invitations/${invitation.id}/accept`, () => {
        joined = true;
        return HttpResponse.json(
          {
            id: '6f1c2a52-6a0e-4a3b-9d61-000000000077',
            name: 'Acme',
            slug: 'acme',
            logoUrl: null,
            timezone: 'Europe/Moscow',
            workingDays: [1, 2, 3, 4, 5],
            membersCanCreateProjects: true,
            role: 'member',
          },
          { status: 201 },
        );
      }),
      visitsAccepted(),
    );
    const { router } = renderWithProviders('/onboarding');
    await userEvent.click(await screen.findByRole('button', { name: 'Принять' }));

    await screen.findByRole('heading', { name: 'Acme' });
    expect(router.state.location.pathname).toBe('/o/acme');
  });

  it('asks to verify the email instead of showing invitations', async () => {
    server.use(
      meAs(makeUser({ name: 'Глеб', emailVerified: false })),
      organizationsAre([]),
      incomingInvitationsAre([]),
    );
    renderWithProviders('/onboarding');
    expect(
      await screen.findByText('Подтвердите email, чтобы увидеть приглашения'),
    ).toBeInTheDocument();
  });

  it('lists the organizations of the user with links to them', async () => {
    server.use(
      verifiedAnna(),
      organizationsAre([makeOrganizationItem({ name: 'Acme', slug: 'acme' })]),
      incomingInvitationsAre([]),
    );
    renderWithProviders('/onboarding');

    const section = (await screen.findByRole('heading', { name: 'Ваши организации' })).closest(
      'section',
    ) as HTMLElement;
    expect(within(section).getByRole('link', { name: /Acme/ })).toHaveAttribute('href', '/o/acme');
  });

  it('shows skeletons and marks the page busy while the user loads', async () => {
    server.use(
      http.get('*/api/me', async () => {
        await new Promise((resolve) => setTimeout(resolve, 100));
        return HttpResponse.json(makeUser());
      }),
      organizationsAre([]),
      incomingInvitationsAre([]),
    );
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <OnboardingPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryByRole('heading', { name: /Добро пожаловать/ })).not.toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'Добро пожаловать, Анна!' }),
    ).toBeInTheDocument();
  });

  it('does not show the data of the previous user after another user signs in', async () => {
    server.use(
      verifiedAnna(),
      organizationsAre([makeOrganizationItem({ name: 'Acme', slug: 'acme' })]),
      incomingInvitationsAre([
        makeIncomingInvitation({ organization: { name: 'Gamma', slug: 'gamma' } }),
      ]),
      http.post('*/api/auth/sign-out', () => {
        server.use(meAsGuest());
        return HttpResponse.json({ success: true });
      }),
    );
    const { router } = renderWithProviders('/onboarding');
    await screen.findByText('Gamma');
    await userEvent.click(await screen.findByRole('button', { name: 'Анна' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Выйти' }));
    await screen.findByRole('heading', { name: 'Вход' });

    // Sign-in is covered by the login page tests, so the second sign-in is simulated by the API returning Boris.
    server.use(
      meAs(
        makeUser({
          id: '9b7e0c1d-5a1f-4c52-8f3e-2d9d6a7e1b22',
          name: 'Борис',
          email: 'boris@example.com',
          emailVerified: true,
        }),
      ),
      organizationsAre([]),
      incomingInvitationsAre([]),
    );
    await router.navigate('/onboarding');

    expect(
      await screen.findByRole('heading', { name: 'Добро пожаловать, Борис!' }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Приглашений пока нет/)).toBeInTheDocument();
    expect(screen.queryByText(/Анна/)).not.toBeInTheDocument();
    expect(screen.queryByText('Acme')).not.toBeInTheDocument();
    expect(screen.queryByText('Gamma')).not.toBeInTheDocument();
  });
});
