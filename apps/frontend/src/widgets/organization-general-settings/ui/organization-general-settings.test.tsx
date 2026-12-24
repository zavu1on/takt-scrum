import type { MemberResponse } from '@takt/contracts';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach } from 'vitest';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationSettingsServer,
  visitsAccepted,
} from '@/test/organizations';
import { makeNotification } from '@/test/notifications';
import { myIssuesAre } from '@/test/issues';
import { projectsAre } from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { activeSprintsAre } from '@/test/sprints';
import { makeUser, meAs } from '@/test/users';
import { setViewportWidth } from '@/test/viewport';

let restoreViewport: () => void;
afterEach(() => restoreViewport?.());

const member = (name: string, role: MemberResponse['role'], n: number): MemberResponse => ({
  membershipId: `7f1c2a52-6a0e-4a3b-9d61-${String(n).padStart(12, '0')}`,
  userId: `3f1c2a52-6a0e-4a3b-9d61-${String(n).padStart(12, '0')}`,
  name,
  email: `${name.toLowerCase()}@example.com`,
  avatarUrl: null,
  role,
  joinedAt: '2026-01-01T00:00:00.000Z',
});

describe('leaving the organization', () => {
  it('leaves Acme after a confirmation and opens Beta without Acme in the switcher', async () => {
    const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme', role: 'member' });
    const beta = makeOrganizationItem({ name: 'Beta', slug: 'beta', role: 'member' });
    let left = false;
    server.use(
      meAs(makeUser({ name: 'Борис' })),
      visitsAccepted(),
      http.get('*/api/organizations', () => HttpResponse.json(left ? [beta] : [acme, beta])),
      http.get('*/api/organizations/:orgId', ({ params }) =>
        HttpResponse.json(makeOrganizationDetail(params.orgId === acme.id ? acme : beta)),
      ),
      http.post('*/api/organizations/:orgId/leave', () => {
        left = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    restoreViewport = setViewportWidth(1280);
    const { router } = renderWithProviders('/o/acme/settings/general');

    await userEvent.click(await screen.findByRole('button', { name: 'Покинуть организацию' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Покинуть организацию «Acme»?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Покинуть' }));

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/o/beta'));
    await userEvent.click(await screen.findByRole('button', { name: /Beta/ }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByText('Beta')).toBeInTheDocument();
    expect(within(menu).queryByText('Acme')).not.toBeInTheDocument();
  });

  it('forgets the notifications of the organization the user has left', async () => {
    const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme', role: 'member' });
    const beta = makeOrganizationItem({ name: 'Beta', slug: 'beta', role: 'member' });
    let isMember = true;
    // The server has deleted the notifications of Acme, and the next read of them is slow.
    let slow = false;
    server.use(
      meAs(makeUser({ name: 'Борис' })),
      visitsAccepted(),
      projectsAre([]),
      http.get('*/api/organizations/:orgId/members', () => HttpResponse.json([])),
      myIssuesAre([]),
      activeSprintsAre([]),
      http.get('*/api/organizations', () => HttpResponse.json(isMember ? [acme, beta] : [beta])),
      http.get('*/api/organizations/:orgId', ({ params }) =>
        HttpResponse.json(makeOrganizationDetail(params.orgId === acme.id ? acme : beta)),
      ),
      http.get('*/api/organizations/:orgId/notifications', async ({ params }) => {
        if (params.orgId !== acme.id)
          return HttpResponse.json({ notifications: [], unreadCount: 0 });
        if (slow) await new Promise(() => {});
        return HttpResponse.json({ notifications: [makeNotification()], unreadCount: 1 });
      }),
      http.post('*/api/organizations/:orgId/leave', () => {
        isMember = false;
        slow = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    restoreViewport = setViewportWidth(1280);
    const { router, queryClient } = renderWithProviders('/o/acme/settings/general');
    await screen.findByRole('button', { name: 'Уведомления: 1' });

    await userEvent.click(screen.getByRole('button', { name: 'Покинуть организацию' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Покинуть организацию «Acme»?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Покинуть' }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/o/beta'));
    await vi.waitFor(() => expect(queryClient.isFetching()).toBe(0));

    // Boris is invited back and returns soon.
    isMember = true;
    await act(() => queryClient.invalidateQueries({ queryKey: ['organizations'] }));
    await act(() => router.navigate('/o/acme/settings/general'));

    await screen.findByRole('button', { name: 'Покинуть организацию' });
    expect(screen.getByRole('button', { name: 'Уведомления' })).toBeInTheDocument();
  });
});

describe('transferring the ownership', () => {
  it('lets the owner pick an active member and confirm, then shows the leave button instead', async () => {
    const state = organizationSettingsServer('owner');
    const boris = member('Борис', 'member', 2);
    let members = [member('Анна', 'owner', 1), boris];
    const transfers: unknown[] = [];
    server.use(
      http.get('*/api/organizations/:orgId/members', () => HttpResponse.json(members)),
      http.post('*/api/organizations/:orgId/ownership-transfer', async ({ request }) => {
        transfers.push(await request.json());
        members = [member('Анна', 'admin', 1), { ...boris, role: 'owner' }];
        state.setDetail({ ...state.getDetail(), role: 'admin' });
        return HttpResponse.json(state.getDetail());
      }),
    );
    restoreViewport = setViewportWidth(1280);
    renderWithProviders('/o/acme/settings/general');

    expect(
      await screen.findByText(
        'Чтобы покинуть организацию, сначала передайте владение другому участнику.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Покинуть организацию' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Передать владение' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Передать владение' });
    const confirm = within(dialog).getByRole('button', { name: 'Передать' });
    expect(confirm).toBeDisabled();
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Новый владелец' }));
    expect(screen.queryByRole('option', { name: /Анна/ })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('option', { name: /Борис/ }));
    await userEvent.click(confirm);

    expect(await screen.findByRole('button', { name: 'Покинуть организацию' })).toBeInTheDocument();
    expect(transfers).toEqual([{ membershipId: boris.membershipId }]);
    expect(screen.queryByRole('button', { name: 'Передать владение' })).not.toBeInTheDocument();
  });
});
