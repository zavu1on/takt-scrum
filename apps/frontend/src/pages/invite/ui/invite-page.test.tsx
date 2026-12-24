import { focusManager } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { server } from '@/test/server';
import { renderWithProviders } from '@/test/render';
import {
  invitationPreviewIs,
  invitationPreviewMissing,
  makeInvitationPreview,
} from '@/test/invitations';
import { makeOrganizationItem, organizationsAre } from '@/test/organizations';
import { makeUser, meAs, meAsGuest } from '@/test/users';

/** The server has saved the answer, but its reply is held until the test releases it. */
function answeredWithSlowReply(action: 'accept' | 'decline') {
  const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme', role: 'member' });
  let releaseReply!: () => void;
  const replyReleased = new Promise<void>((resolve) => (releaseReply = resolve));
  let answered = false;
  server.use(
    meAs(makeUser({ email: 'vera@example.com' })),
    http.get('*/api/invitations', () =>
      HttpResponse.json(
        makeInvitationPreview({
          accountExists: true,
          status: answered ? (action === 'accept' ? 'accepted' : 'declined') : 'pending',
        }),
      ),
    ),
    http.post(`*/api/invitations/tok-1/${action}`, async () => {
      answered = true;
      await replyReleased;
      if (action === 'decline') return new HttpResponse(null, { status: 204 });
      return HttpResponse.json({
        ...acme,
        timezone: 'Europe/Moscow',
        workingDays: [1, 2, 3, 4, 5],
        membersCanCreateProjects: true,
      });
    }),
    organizationsAre(action === 'accept' ? [acme] : []),
    http.put('*/api/organizations/:orgId/visit', () => new HttpResponse(null, { status: 204 })),
  );
  return releaseReply;
}

/** The user leaves the tab and comes back, so the preview is loaded again. */
async function refocusAndWaitForAnsweredPreview() {
  focusManager.setFocused(false);
  focusManager.setFocused(true);
  expect(await screen.findByText('Приглашение недействительно')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Принять' })).not.toBeInTheDocument();
}

describe('InvitePage', () => {
  it('offers sign-up to a guest whose email has no account', async () => {
    server.use(meAsGuest(), invitationPreviewIs(makeInvitationPreview({ accountExists: false })));
    renderWithProviders('/invite/tok-1');

    expect(await screen.findByText('Анна приглашает вас в Acme')).toBeInTheDocument();
    expect(screen.getByText(/vera@example\.com/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Зарегистрироваться' })).toHaveAttribute(
      'href',
      '/signup?invite=tok-1',
    );
  });

  it('sends a guest with an account to login and back to the invitation', async () => {
    server.use(meAsGuest(), invitationPreviewIs(makeInvitationPreview({ accountExists: true })));
    renderWithProviders('/invite/tok-1');

    expect(await screen.findByRole('link', { name: 'Войти' })).toHaveAttribute(
      'href',
      '/login?redirectTo=%2Finvite%2Ftok-1',
    );
  });

  it('lets the invited user accept and opens the organization', async () => {
    server.use(
      meAs(makeUser({ email: 'vera@example.com' })),
      invitationPreviewIs(makeInvitationPreview({ accountExists: true })),
      http.post('*/api/invitations/tok-1/accept', () =>
        HttpResponse.json({
          ...makeOrganizationItem({ name: 'Acme', slug: 'acme', role: 'member' }),
          timezone: 'Europe/Moscow',
          workingDays: [1, 2, 3, 4, 5],
          membersCanCreateProjects: true,
        }),
      ),
      organizationsAre([makeOrganizationItem({ name: 'Acme', slug: 'acme', role: 'member' })]),
      http.put('*/api/organizations/:orgId/visit', () => new HttpResponse(null, { status: 204 })),
    );
    const { router } = renderWithProviders('/invite/tok-1');
    await userEvent.click(await screen.findByRole('button', { name: 'Принять' }));

    expect(await screen.findByRole('heading', { name: 'Acme' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme');
  });

  it('still opens the organization when the refetched invitation is already accepted', async () => {
    let accepted = false;
    const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme', role: 'member' });
    server.use(
      meAs(makeUser({ email: 'vera@example.com' })),
      http.get('*/api/invitations', () =>
        HttpResponse.json(
          makeInvitationPreview({ accountExists: true, status: accepted ? 'accepted' : 'pending' }),
        ),
      ),
      http.post('*/api/invitations/tok-1/accept', () => {
        accepted = true;
        return HttpResponse.json({
          ...acme,
          timezone: 'Europe/Moscow',
          workingDays: [1, 2, 3, 4, 5],
          membersCanCreateProjects: true,
        });
      }),
      http.get('*/api/organizations', async () => {
        // The slower list lets the refetched preview land first.
        await delay(100);
        return HttpResponse.json(accepted ? [acme] : []);
      }),
      http.put('*/api/organizations/:orgId/visit', () => new HttpResponse(null, { status: 204 })),
    );
    const { router } = renderWithProviders('/invite/tok-1');
    await userEvent.click(await screen.findByRole('button', { name: 'Принять' }));

    expect(await screen.findByRole('heading', { name: 'Acme' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme');
  });

  describe('when the preview is refetched as answered while the reply is pending', () => {
    afterEach(() => focusManager.setFocused(undefined));

    it('still opens the organization after «Принять»', async () => {
      const releaseReply = answeredWithSlowReply('accept');
      const { router } = renderWithProviders('/invite/tok-1');
      await userEvent.click(await screen.findByRole('button', { name: 'Принять' }));
      await refocusAndWaitForAnsweredPreview();
      releaseReply();

      await vi.waitFor(() => expect(router.state.location.pathname).toBe('/o/acme'));
    });

    it('still goes to the root after «Отклонить»', async () => {
      const releaseReply = answeredWithSlowReply('decline');
      const { router } = renderWithProviders('/invite/tok-1');
      await userEvent.click(await screen.findByRole('button', { name: 'Отклонить' }));
      await refocusAndWaitForAnsweredPreview();
      releaseReply();

      // The root sends a user without organizations on to onboarding.
      await vi.waitFor(() => expect(router.state.location.pathname).toBe('/onboarding'));
    });
  });

  it('lets the invited user decline', async () => {
    let declined = false;
    server.use(
      meAs(makeUser({ email: 'Vera@example.com' })),
      invitationPreviewIs(makeInvitationPreview({ accountExists: true })),
      http.post('*/api/invitations/tok-1/decline', () => {
        declined = true;
        return new HttpResponse(null, { status: 204 });
      }),
      organizationsAre([]),
    );
    renderWithProviders('/invite/tok-1');
    await userEvent.click(await screen.findByRole('button', { name: 'Отклонить' }));

    await vi.waitFor(() => expect(declined).toBe(true));
  });

  it('tells another account whom the invitation is for and offers to switch', async () => {
    let signedOut = false;
    server.use(
      meAs(makeUser({ email: 'gleb@example.com' })),
      invitationPreviewIs(makeInvitationPreview({ accountExists: true })),
      http.post('*/api/auth/sign-out', () => {
        signedOut = true;
        server.use(meAsGuest());
        return HttpResponse.json({ success: true });
      }),
    );
    const { router } = renderWithProviders('/invite/tok-1');

    expect(await screen.findByText(/адресовано vera@example\.com/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Принять' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Выйти и сменить аккаунт' }));

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(signedOut).toBe(true);
    expect(router.state.location.search).toBe('?redirectTo=%2Finvite%2Ftok-1');
  });

  it('shows the expired text', async () => {
    server.use(meAsGuest(), invitationPreviewIs(makeInvitationPreview({ status: 'expired' })));
    renderWithProviders('/invite/tok-1');

    expect(
      await screen.findByText('Приглашение истекло, попросите отправить новое'),
    ).toBeInTheDocument();
  });

  it.each(['revoked', 'accepted', 'declined'] as const)(
    'shows the invalid text for a %s invitation with a link to the root',
    async (status) => {
      server.use(meAsGuest(), invitationPreviewIs(makeInvitationPreview({ status })));
      renderWithProviders('/invite/tok-1');

      expect(await screen.findByText('Приглашение недействительно')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'На главную' })).toHaveAttribute('href', '/');
    },
  );

  it('shows the invalid text for an unknown token', async () => {
    server.use(meAsGuest(), invitationPreviewMissing());
    renderWithProviders('/invite/nope');

    expect(await screen.findByText('Приглашение недействительно')).toBeInTheDocument();
  });
});
