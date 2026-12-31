import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ProjectAccess } from '@takt/contracts';
import { delay, http, HttpResponse } from 'msw';
import { incomingInvitationsAre } from '@/test/invitations';
import { backlogIs, boardSprintIs, labelsAre, makeSprint, myIssuesAre } from '@/test/issues';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import {
  LEAD_ACCESS,
  makeProject,
  projectDetailIs,
  projectMembersAre,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { activeSprintsAre } from '@/test/sprints';
import { makeUser, meAs } from '@/test/users';
import { setViewportWidth } from '@/test/viewport';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
// In the order of the server: the most recently opened first.
const tkt = makeProject({ key: 'TKT', name: 'Takt' });
const web = makeProject({ key: 'WEB', name: 'Сайт' });
const old = makeProject({ key: 'OLD', name: 'Архив', archivedAt: '2026-02-01T10:00:00.000Z' });

let reset: () => void;
beforeEach(() => {
  reset = setViewportWidth(1280);
});
afterEach(() => reset());

function signedIn(access: ProjectAccess = LEAD_ACCESS, projects = [tkt, web, old]) {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    incomingInvitationsAre([]),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre(projects),
    projectDetailIs(tkt, access),
    projectVisitsAccepted(),
    backlogIs([]),
    projectMembersAre([]),
    labelsAre([]),
    myIssuesAre([]),
    activeSprintsAre([]),
  );
}

async function openPage(path = '/o/acme') {
  const view = renderWithProviders(path);
  await screen.findByRole('button', { name: 'Анна' });
  await screen.findByRole('heading', { level: 1 });
  return view;
}

const projectDialog = () => screen.findByRole('dialog', { name: 'Выберите проект' });
const searchField = () => screen.findByRole('combobox', { name: 'Поиск по ключу или названию' });
const optionNames = async () =>
  (await within(await projectDialog()).findAllByRole('option')).map((item) => item.textContent);

describe('the project dialog', () => {
  it('lists the active projects, the recent ones first, and opens the backlog with the field', async () => {
    signedIn();
    const { router } = await openPage();

    await userEvent.keyboard('n');
    expect(await optionNames()).toEqual(['TKTTakt', 'WEBСайт']);
    expect(await searchField()).toHaveFocus();
    expect(await searchField()).toHaveValue('');
    expect(screen.getByRole('option', { name: /TKT/ })).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{Enter}');

    expect(await screen.findByRole('textbox', { name: 'Новая задача' })).toHaveFocus();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('a chosen project without edit_issues', () => {
  it('says why once in StrictMode', async () => {
    signedIn({ role: 'viewer', scrumRole: null, permissions: ['view'] });
    const { router } = renderWithProviders('/o/acme', { strict: true });
    await screen.findByRole('heading', { level: 1 });

    await userEvent.keyboard('n');
    await userEvent.click(await screen.findByRole('option', { name: /TKT/ }));

    await screen.findByText('В этом проекте вы не можете создавать задачи');
    expect(screen.getAllByText('В этом проекте вы не можете создавать задачи')).toHaveLength(1);
    expect(router.state.location.state).toBeNull();
  });

  it('opens the backlog without the field and says why', async () => {
    signedIn({ role: 'viewer', scrumRole: null, permissions: ['view'] });
    const { router } = await openPage();

    await userEvent.keyboard('n');
    await userEvent.click(await screen.findByRole('option', { name: /TKT/ }));

    expect(
      await screen.findByText('В этом проекте вы не можете создавать задачи'),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
    expect(screen.queryByRole('textbox', { name: 'Новая задача' })).not.toBeInTheDocument();
    expect(router.state.location.state).toBeNull();
  });
});

describe('the project dialog search and states', () => {
  it('goes to the section of the project found by name', async () => {
    signedIn();
    server.use(boardSprintIs(makeSprint({ status: 'active' })), projectDetailIs(web));
    const { router } = await openPage('/o/acme/projects');

    await userEvent.keyboard('gd');
    await projectDialog();
    await userEvent.keyboard('сай');
    expect(await optionNames()).toEqual(['WEBСайт']);
    await userEvent.keyboard('{Enter}');

    expect(router.state.location.pathname).toBe('/o/acme/p/WEB/board');
  });

  it('says that nothing is found', async () => {
    signedIn();
    await openPage();
    await userEvent.keyboard('n');
    await screen.findByRole('option', { name: /TKT/ });

    await userEvent.keyboard('zzz');

    expect(within(await projectDialog()).getByText('Ничего не найдено')).toBeInTheDocument();
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('says that there are no projects yet, without archived ones', async () => {
    signedIn(LEAD_ACCESS, [old]);
    await openPage();

    await userEvent.keyboard('n');

    expect(await within(await projectDialog()).findByText('Проектов пока нет')).toBeInTheDocument();
  });

  it('shows the loading state', async () => {
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects', async () => {
        await delay('infinite');
      }),
    );
    await openPage();

    await userEvent.keyboard('n');

    expect((await projectDialog()).querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('retries after a server error', async () => {
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects', () =>
        HttpResponse.json({ statusCode: 500, error: 'Error', message: 'Failed' }, { status: 500 }),
      ),
    );
    await openPage();
    await userEvent.keyboard('n');
    const retry = await within(await projectDialog()).findByRole('button', { name: 'Повторить' });

    server.use(projectsAre([tkt, web]));
    retry.focus();
    await userEvent.keyboard('{Enter}');

    expect(await optionNames()).toEqual(['TKTTakt', 'WEBСайт']);
    expect(await searchField()).toHaveFocus();
  });

  it('closes on Esc, stays at the address and gives the focus back', async () => {
    signedIn();
    const { router } = await openPage();
    const logo = screen.getByRole('link', { name: 'Takt' });
    logo.focus();

    await userEvent.keyboard('n');
    await projectDialog();
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme');
    await vi.waitFor(() => expect(logo).toHaveFocus());
  });
});
