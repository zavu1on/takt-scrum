import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ProjectAccess } from '@takt/contracts';
import { commentsAre } from '@/test/comments';
import { incomingInvitationsAre } from '@/test/invitations';
import {
  backlogIs,
  boardSprintIs,
  issueDetailIs,
  labelsAre,
  makeIssueDetail,
  makeSprint,
  myIssuesAre,
} from '@/test/issues';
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
import { activeSprintsAre, makeSprintOverview, sprintOverviewIs } from '@/test/sprints';
import { makeUser, meAs } from '@/test/users';
import { setViewportWidth } from '@/test/viewport';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });
const VIEWER: ProjectAccess = { role: 'viewer', scrumRole: null, permissions: ['view'] };
const activeSprint = makeSprint({ name: 'Спринт 1', number: 1, status: 'active' });

let reset: () => void;
beforeEach(() => {
  reset = setViewportWidth(1280);
});
afterEach(() => reset());

function signedIn(access: ProjectAccess = LEAD_ACCESS) {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    incomingInvitationsAre([]),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, access),
    projectVisitsAccepted(),
    backlogIs([]),
    boardSprintIs(activeSprint),
    sprintOverviewIs(makeSprintOverview()),
    commentsAre([]),
    projectMembersAre([]),
    labelsAre([]),
    myIssuesAre([]),
    activeSprintsAre([]),
  );
}

const projectHeader = () => screen.findByRole('heading', { level: 1, name: 'TKT · Takt' });

describe('hotkeys G', () => {
  it('opens the board from the backlog with G and D', async () => {
    signedIn();
    const { router } = renderWithProviders('/o/acme/p/TKT/backlog');
    await projectHeader();

    await userEvent.keyboard('gd');

    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board');
  });

  it('opens the active sprint from the board with G and S', async () => {
    signedIn();
    const { router } = renderWithProviders('/o/acme/p/TKT/board');
    await projectHeader();

    await userEvent.keyboard('gs');

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1'));
  });

  it('opens the reports and the backlog for a Viewer', async () => {
    signedIn(VIEWER);
    const { router } = renderWithProviders('/o/acme/p/TKT/board');
    await projectHeader();

    await userEvent.keyboard('gr');
    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/reports'));
    await userEvent.keyboard('gb');
    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog'));
  });

  it('does nothing on the profile page', async () => {
    signedIn();
    const { router } = renderWithProviders('/me/profile');
    await screen.findByRole('heading', { level: 2, name: 'Профиль' });

    await userEvent.keyboard('ngb');

    expect(router.state.location.pathname).toBe('/me/profile');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

const newIssueField = () => screen.findByRole('textbox', { name: 'Новая задача' });

describe('hotkey N', () => {
  it('opens the backlog with the empty focused field from the board', async () => {
    signedIn();
    const { router } = renderWithProviders('/o/acme/p/TKT/board?assignee=me');
    await screen.findByRole('heading', { name: 'Спринт 1' });

    await userEvent.keyboard('n');

    const field = await newIssueField();
    expect(field).toHaveFocus();
    expect(field).toHaveValue('');
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
    expect(router.state.location.search).toBe('');
  });

  it('closes the card opened from the board', async () => {
    signedIn();
    server.use(issueDetailIs(makeIssueDetail({ key: 'TKT-1', title: 'Форма входа' })));
    const { router } = renderWithProviders('/o/acme/p/TKT/board/issues/TKT-1');
    await screen.findByRole('dialog', { name: /TKT-1/ });

    await userEvent.keyboard('n');

    expect(await newIssueField()).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
  });

  it('closes the card of the backlog and keeps the filter', async () => {
    signedIn();
    server.use(issueDetailIs(makeIssueDetail({ key: 'TKT-1', title: 'Форма входа' })));
    const { router } = renderWithProviders('/o/acme/p/TKT/issues/TKT-1?type=bug');
    await screen.findByRole('dialog', { name: /TKT-1/ });

    await userEvent.keyboard('n');

    expect(await newIssueField()).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
    expect(router.state.location.search).toBe('?type=bug');
  });

  it.each([false, true])('opens the field only once, strict mode %s', async (strict) => {
    signedIn();
    const { router } = renderWithProviders('/o/acme/p/TKT/board', { strict });
    await screen.findByRole('heading', { name: 'Спринт 1' });
    await userEvent.keyboard('n');
    await newIssueField();

    // A reload reads the state of the history entry, which must not ask for the field any more.
    expect(router.state.location.state).toBeNull();
    await act(() => router.navigate(-1));
    await screen.findByRole('heading', { name: 'Спринт 1' });
    await act(() => router.navigate(1));
    await screen.findByRole('region', { name: 'Бэклог' });
    expect(screen.queryByRole('textbox', { name: 'Новая задача' })).not.toBeInTheDocument();
  });

  it('does nothing for a Viewer on the board', async () => {
    signedIn(VIEWER);
    const { router } = renderWithProviders('/o/acme/p/TKT/board');
    await screen.findByRole('heading', { name: 'Спринт 1' });

    await userEvent.keyboard('n');

    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('a project that does not exist', () => {
  it.each(['n', 'gd'])('asks for another project on %s', async (keys) => {
    signedIn();
    const { router } = renderWithProviders('/o/acme/p/NOPE/backlog');
    await screen.findByRole('heading', { name: 'Проект не найден' });

    await userEvent.keyboard(keys);

    expect(await screen.findByRole('dialog', { name: 'Выберите проект' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/NOPE/backlog');
  });
});
