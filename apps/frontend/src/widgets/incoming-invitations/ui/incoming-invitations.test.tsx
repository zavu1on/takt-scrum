import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { incomingInvitationsAre, makeIncomingInvitation } from '@/test/invitations';
import { makeOrganizationItem, visitsAccepted } from '@/test/organizations';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';
import { IncomingInvitations } from '../index';

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/onboarding']}>
        <Routes>
          <Route path="/onboarding" element={<IncomingInvitations />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('IncomingInvitations', () => {
  it('says there are no invitations and names the email to be invited on', async () => {
    server.use(meAs(makeUser({ emailVerified: true })), incomingInvitationsAre([]));
    setup();
    expect(
      await screen.findByText(
        'Приглашений пока нет. Попросите коллегу пригласить вас на anna@example.com',
      ),
    ).toBeInTheDocument();
  });

  it('asks to verify the email instead of listing invitations', async () => {
    server.use(meAs(makeUser({ emailVerified: false })), incomingInvitationsAre([]));
    setup();
    expect(
      await screen.findByText('Подтвердите email, чтобы увидеть приглашения'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Приглашений пока нет/)).not.toBeInTheDocument();
  });

  it('shows skeleton rows and marks the block busy while the list loads', async () => {
    server.use(
      meAs(makeUser({ emailVerified: true })),
      http.get('*/api/me/invitations', async () => {
        await new Promise((resolve) => setTimeout(resolve, 100));
        return HttpResponse.json([]);
      }),
    );
    const { container } = setup();
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    await screen.findByText(/Приглашений пока нет/);
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('lists invitations and opens the organization after «Принять»', async () => {
    const invitation = makeIncomingInvitation({
      organization: { name: 'Acme', slug: 'acme' },
      role: 'admin',
      invitedByName: 'Анна',
    });
    server.use(
      meAs(makeUser({ emailVerified: true })),
      incomingInvitationsAre([invitation]),
      http.post(`*/api/me/invitations/${invitation.id}/accept`, () =>
        HttpResponse.json(
          {
            id: '6f1c2a52-6a0e-4a3b-9d61-000000000077',
            name: 'Acme',
            slug: 'acme',
            logoUrl: null,
            timezone: 'Europe/Moscow',
            workingDays: [1, 2, 3, 4, 5],
            membersCanCreateProjects: true,
            role: 'admin',
          },
          { status: 201 },
        ),
      ),
    );
    setup();
    const item = (await screen.findByText('Acme')).closest('li') as HTMLElement;
    expect(within(item).getByText('Администратор, пригласил(а) Анна')).toBeInTheDocument();
    await userEvent.click(within(item).getByRole('button', { name: 'Принять' }));

    expect(await screen.findByTestId('where')).toHaveTextContent('/o/acme');
  });

  it('opens the organization when the invitation leaves the list before the organizations arrive', async () => {
    const invitation = makeIncomingInvitation({ organization: { name: 'Acme', slug: 'acme' } });
    const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme', role: 'member' });
    let releaseList!: () => void;
    const listReleased = new Promise<void>((resolve) => (releaseList = resolve));
    let joined = false;
    server.use(
      meAs(makeUser({ emailVerified: true })),
      http.get('*/api/organizations', async () => {
        if (!joined) return HttpResponse.json([]);
        await listReleased;
        return HttpResponse.json([acme]);
      }),
      http.get('*/api/organizations/:id/members', () => HttpResponse.json([])),
      http.get('*/api/me/invitations', () => HttpResponse.json(joined ? [] : [invitation])),
      http.post(`*/api/me/invitations/${invitation.id}/accept`, () => {
        joined = true;
        return HttpResponse.json({
          ...acme,
          timezone: 'Europe/Moscow',
          workingDays: [1, 2, 3, 4, 5],
          membersCanCreateProjects: true,
        });
      }),
      visitsAccepted(),
    );
    // The whole page, because its organization list makes the accept wait for a refetch.
    const { router } = renderWithProviders('/onboarding');
    await userEvent.click(await screen.findByRole('button', { name: 'Принять' }));

    await vi.waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Принять' })).not.toBeInTheDocument(),
    );
    releaseList();

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/o/acme'));
  });

  it('removes a declined invitation from the list', async () => {
    const invitation = makeIncomingInvitation({ organization: { name: 'Gamma', slug: 'gamma' } });
    let declined = false;
    server.use(
      meAs(makeUser({ emailVerified: true })),
      http.get('*/api/me/invitations', () => HttpResponse.json(declined ? [] : [invitation])),
      http.post(`*/api/me/invitations/${invitation.id}/decline`, () => {
        declined = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Отклонить' }));

    expect(await screen.findByText(/Приглашений пока нет/)).toBeInTheDocument();
    expect(screen.queryByText('Gamma')).not.toBeInTheDocument();
  });
});
