import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { makeOrganizationItem, organizationsAre, visitsAccepted } from '@/test/organizations';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ id: '6f1c2a52-6a0e-4a3b-9d61-0000000000aa', slug: 'acme' });

function useApi({ emailVerified = true } = {}) {
  server.use(
    meAs(makeUser({ emailVerified })),
    organizationsAre([acme]),
    http.get('*/api/organizations/:id/members', () => HttpResponse.json([])),
    visitsAccepted(),
  );
}

describe('OnboardingColleaguesPage', () => {
  it('stays on step 2 of 3 after a reload', async () => {
    useApi();
    renderWithProviders('/onboarding/new/acme/colleagues');
    expect(await screen.findByText('Шаг 2 из 3. Коллеги')).toBeInTheDocument();
    expect(screen.getByLabelText('Адреса коллег')).toBeInTheDocument();
  });

  it('invites colleagues and opens the first project step', async () => {
    let body: unknown;
    useApi();
    server.use(
      http.post(`*/api/organizations/${acme.id}/invitations`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json([], { status: 201 });
      }),
    );
    const { router } = renderWithProviders('/onboarding/new/acme/colleagues');
    await userEvent.type(await screen.findByLabelText('Адреса коллег'), 'boris@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Пригласить' }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/onboarding/new/acme/project'),
    );
    expect(body).toEqual({ emails: ['boris@example.com'], role: 'member' });
  });

  it('skips the step without creating invitations', async () => {
    let invited = false;
    useApi();
    server.use(
      http.post(`*/api/organizations/${acme.id}/invitations`, () => {
        invited = true;
        return HttpResponse.json([], { status: 201 });
      }),
    );
    const { router } = renderWithProviders('/onboarding/new/acme/colleagues');
    await userEvent.click(await screen.findByRole('button', { name: 'Пропустить' }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/onboarding/new/acme/project'),
    );
    expect(invited).toBe(false);
  });

  it('asks to verify the email and offers only «Продолжить»', async () => {
    useApi({ emailVerified: false });
    const { router } = renderWithProviders('/onboarding/new/acme/colleagues');

    expect(
      await screen.findByText('Подтвердите email, чтобы приглашать коллег'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Адреса коллег')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Пригласить' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Продолжить' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/onboarding/new/acme/project'),
    );
  });
});
