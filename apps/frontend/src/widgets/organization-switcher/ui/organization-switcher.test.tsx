import type { IncomingInvitationsResponse, MyOrganizationsResponse } from '@takt/contracts';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { incomingInvitationsAre, makeIncomingInvitation } from '@/test/invitations';
import { makeOrganizationItem, organizationsAre, visitsAccepted } from '@/test/organizations';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';
import { setViewportWidth } from '@/test/viewport';

let reset: () => void;
beforeEach(() => {
  reset = setViewportWidth(1280);
});
afterEach(() => reset());

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const beta = makeOrganizationItem({ name: 'Beta', slug: 'beta', role: 'member' });

const switcherButton = (name: string | RegExp) => screen.findByRole('button', { name });

describe('OrganizationSwitcher organizations', () => {
  beforeEach(() => {
    server.use(
      meAs(makeUser()),
      organizationsAre([acme, beta]),
      incomingInvitationsAre([]),
      http.get('*/api/organizations/:id/members', () => HttpResponse.json([])),
      visitsAccepted(),
    );
  });

  it('shows the current organization and lists all of them in the order of the list', async () => {
    renderWithProviders('/o/acme');
    await userEvent.click(await switcherButton(/Acme/));
    const menu = await screen.findByRole('menu');
    const items = within(menu).getAllByRole('menuitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveAccessibleName('Acme');
    expect(items[1]).toHaveAccessibleName('Beta');
    expect(items[2]).toHaveAccessibleName('Создать организацию');
    expect(within(menu).getByRole('menuitem', { name: 'Acme' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(within(menu).getByRole('menuitem', { name: 'Beta' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('moves to another organization and then shows its name', async () => {
    const { router } = renderWithProviders('/o/acme');
    await userEvent.click(await switcherButton(/Acme/));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Beta' }));

    expect(router.state.location.pathname).toBe('/o/beta');
    expect(await switcherButton(/Beta/)).toBeInTheDocument();
  });

  it('opens the creation wizard from "Создать организацию"', async () => {
    const { router } = renderWithProviders('/o/acme');
    await userEvent.click(await switcherButton(/Acme/));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Создать организацию' }));
    expect(router.state.location.pathname).toBe('/onboarding/new');
  });

  it('shows no badge and no invitation list without invitations', async () => {
    renderWithProviders('/o/acme');
    const button = await switcherButton(/Acme/);
    expect(button).toHaveAccessibleName('Acme');
    await userEvent.click(button);
    expect(screen.queryByRole('group', { name: 'Приглашения' })).not.toBeInTheDocument();
  });
});

describe('OrganizationSwitcher incoming invitations', () => {
  const invitation = makeIncomingInvitation({
    organization: { name: 'Acme', slug: 'acme' },
    role: 'admin',
    invitedByName: 'Анна',
  });

  /** @param listAfterAccept holds the refetch of the organization list that follows the accept. */
  function veraIsInvited({ listAfterAccept = Promise.resolve() } = {}) {
    let organizations: MyOrganizationsResponse = [beta];
    let invitations: IncomingInvitationsResponse = [invitation];
    server.use(
      meAs(makeUser({ name: 'Вера' })),
      http.get('*/api/organizations', async () => {
        if (organizations.includes(acme)) await listAfterAccept;
        return HttpResponse.json(organizations);
      }),
      http.get('*/api/me/invitations', () => HttpResponse.json(invitations)),
      http.post('*/api/me/invitations/:id/accept', () => {
        organizations = [beta, acme];
        invitations = [];
        return HttpResponse.json({
          ...acme,
          timezone: 'Europe/Moscow',
          workingDays: [1, 2, 3, 4, 5],
          membersCanCreateProjects: false,
        });
      }),
      http.post('*/api/me/invitations/:id/decline', () => {
        invitations = [];
        return new HttpResponse(null, { status: 204 });
      }),
      http.get('*/api/organizations/:id/members', () => HttpResponse.json([])),
      visitsAccepted(),
    );
  }

  it('shows the badge with the number and the invitation, and accepting opens the organization', async () => {
    veraIsInvited();
    const { router } = renderWithProviders('/o/beta');
    const button = await switcherButton(/Beta/);
    expect(await within(button).findByText('1')).toBeInTheDocument();

    await userEvent.click(button);
    const group = await screen.findByRole('group', { name: 'Приглашения' });
    expect(within(group).getByText('Acme')).toBeInTheDocument();
    expect(within(group).getByText(/Администратор/)).toBeInTheDocument();
    await userEvent.click(within(group).getByRole('menuitem', { name: 'Принять' }));

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/o/acme'));
    expect(await switcherButton(/Acme/)).toBeInTheDocument();
  });

  it('opens the organization when the invitation leaves the menu before the organizations arrive', async () => {
    let releaseList!: () => void;
    veraIsInvited({ listAfterAccept: new Promise<void>((resolve) => (releaseList = resolve)) });
    const { router } = renderWithProviders('/o/beta');
    const button = await switcherButton(/Beta/);
    await within(button).findByText('1');
    await userEvent.click(button);
    const group = await screen.findByRole('group', { name: 'Приглашения' });
    await userEvent.click(within(group).getByRole('menuitem', { name: 'Принять' }));

    await vi.waitFor(() =>
      expect(screen.queryByRole('group', { name: 'Приглашения' })).not.toBeInTheDocument(),
    );
    releaseList();

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/o/acme'));
    await vi.waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });

  it('removes the invitation and the badge when it is declined', async () => {
    veraIsInvited();
    renderWithProviders('/o/beta');
    const button = await switcherButton(/Beta/);
    await within(button).findByText('1');
    await userEvent.click(button);
    const group = await screen.findByRole('group', { name: 'Приглашения' });
    await userEvent.click(within(group).getByRole('menuitem', { name: 'Отклонить' }));

    await vi.waitFor(() =>
      expect(screen.queryByRole('group', { name: 'Приглашения' })).not.toBeInTheDocument(),
    );
    expect(within(button).queryByText('1')).not.toBeInTheDocument();
  });
});

describe('OrganizationSwitcher hotkey O', () => {
  beforeEach(() => {
    server.use(
      meAs(makeUser()),
      organizationsAre([acme, beta]),
      incomingInvitationsAre([]),
      http.get('*/api/organizations/:id/members', () => HttpResponse.json([])),
      visitsAccepted(),
    );
  });

  it('opens the menu with the focus in it and moves to the chosen organization', async () => {
    const { router } = renderWithProviders('/o/acme');
    await switcherButton(/Acme/);

    await userEvent.keyboard('o');
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Acme' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}{Enter}');

    expect(router.state.location.pathname).toBe('/o/beta');
    expect(await switcherButton(/Beta/)).toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('closes on Esc and stays at the address', async () => {
    const { router } = renderWithProviders('/o/acme');
    await switcherButton(/Acme/);

    await userEvent.keyboard('o');
    await screen.findByRole('menu');
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme');
  });

  it('opens the sidebar and the menu on a narrow window', async () => {
    reset();
    reset = setViewportWidth(768);
    renderWithProviders('/o/acme');
    await screen.findByRole('button', { name: 'Меню' });

    await userEvent.keyboard('o');

    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Acme' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Beta' })).toBeInTheDocument();
    expect(menu).toContainElement(document.activeElement as HTMLElement);
  });
});
