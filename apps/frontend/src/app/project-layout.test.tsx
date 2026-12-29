import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import { http, HttpResponse } from 'msw';
import { incomingInvitationsAre } from '@/test/invitations';
import {
  backlogIs,
  boardIs,
  boardSprintIs,
  labelsAre,
  makeBoardIssue,
  makeSprint,
} from '@/test/issues';
import {
  favoriteAccepted,
  makeProject,
  projectDetailIs,
  projectMembersAre,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { retroIs } from '@/test/retro';
import { server } from '@/test/server';
import {
  makeSprintOverview,
  sprintHistoryIs,
  sprintOverviewIs,
  startedSprintsAre,
} from '@/test/sprints';
import { makeUser, meAs } from '@/test/users';
import { setViewportWidth } from '@/test/viewport';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });

function signedIn(visits?: (key: string) => void) {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt, makeProject({ key: 'WEB', name: 'Сайт' })]),
    projectDetailIs(tkt),
    projectVisitsAccepted(visits),
    backlogIs([]),
    incomingInvitationsAre([]),
    projectMembersAre([]),
    labelsAre([]),
  );
}

describe('ProjectLayout', () => {
  let reset: () => void;
  beforeEach(() => {
    reset = setViewportWidth(1280);
  });
  afterEach(() => reset());

  it('redirects the project address to its backlog with the header and the backlog section', async () => {
    signedIn();
    const { router } = renderWithProviders('/o/acme/p/TKT');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'TKT · Takt' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Бэклог' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
    expect(screen.getByRole('link', { name: 'Бэклог' })).toHaveAttribute('aria-current', 'page');
  });

  it('records one opening per project', async () => {
    const visits: string[] = [];
    signedIn((key) => visits.push(key));
    renderWithProviders('/o/acme/p/TKT');
    await screen.findByRole('heading', { level: 1, name: 'TKT · Takt' });
    await waitFor(() => expect(visits).toEqual(['TKT']));
    // The refetch of the list after the mark must not mark the project again.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(visits).toEqual(['TKT']);
  });

  it('stars the project in the header and lifts it in the sidebar', async () => {
    signedIn();
    let list = [makeProject({ key: 'WEB', name: 'Сайт' }), tkt];
    server.use(
      http.get('*/api/organizations/:orgId/projects', () => HttpResponse.json(list)),
      ...favoriteAccepted((key, isFavorite) => {
        list = list.map((project) => (project.key === key ? { ...project, isFavorite } : project));
        // The star refetches the project after the mark, so the card must keep the mark like the server does.
        server.use(projectDetailIs({ ...tkt, isFavorite }));
      }),
    );
    renderWithProviders('/o/acme/p/TKT/backlog');
    const heading = await screen.findByRole('heading', { level: 1, name: 'TKT · Takt' });
    const header = heading.closest('header') as HTMLElement;
    await userEvent.click(within(header).getByRole('button', { name: 'Добавить в избранное' }));
    expect(
      await within(header).findByRole('button', { name: 'Убрать из избранного', pressed: true }),
    ).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Организация' });
    await waitFor(() => {
      const keys = within(nav)
        .getAllByRole('link', { name: /^(WEB|TKT)/ })
        .map((link) => link.getAttribute('href'));
      expect(keys).toEqual(['/o/acme/p/TKT/backlog', '/o/acme/p/WEB/backlog']);
    });
  });

  it('opens the settings of the project from the «Настройки» tab and marks the tab as current', async () => {
    signedIn();
    server.use(
      projectDetailIs(tkt, { role: 'viewer', scrumRole: null, permissions: ['view'] }),
      projectMembersAre([]),
    );
    const { router } = renderWithProviders('/o/acme/p/TKT/backlog');
    await userEvent.click(await screen.findByRole('link', { name: 'Настройки' }));
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/settings');
    expect(screen.getByRole('link', { name: 'Настройки' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Бэклог' })).not.toHaveAttribute('aria-current');
  });

  it('shows the tabs «Бэклог», «Доска», «Спринт», «Отчёты» and «Настройки» in this order to a viewer', async () => {
    signedIn();
    server.use(projectDetailIs(tkt, { role: 'viewer', scrumRole: null, permissions: ['view'] }));
    renderWithProviders('/o/acme/p/TKT/backlog');
    const nav = await screen.findByRole('navigation', { name: 'Разделы проекта' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Бэклог', 'Доска', 'Спринт', 'Отчёты', 'Настройки']);
  });

  it('opens the reports from the «Отчёты» tab and marks the tab as current', async () => {
    signedIn();
    server.use(startedSprintsAre([]));
    const { router } = renderWithProviders('/o/acme/p/TKT/backlog');
    await userEvent.click(await screen.findByRole('link', { name: 'Отчёты' }));
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/reports');
    expect(screen.getByRole('link', { name: 'Отчёты' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Бэклог' })).not.toHaveAttribute('aria-current');
    expect(await screen.findByRole('heading', { level: 2, name: 'Отчёты' })).toBeInTheDocument();
  });

  it('opens the board from the «Доска» tab and marks the tab as current', async () => {
    signedIn();
    server.use(boardIs([makeBoardIssue({ key: 'TKT-1', title: 'Форма входа' })]));
    const { router } = renderWithProviders('/o/acme/p/TKT/backlog');
    await userEvent.click(await screen.findByRole('link', { name: 'Доска' }));
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board');
    expect(screen.getByRole('link', { name: 'Доска' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Бэклог' })).not.toHaveAttribute('aria-current');
  });

  it('keeps the «Доска» tab current while a card is open over the board', async () => {
    signedIn();
    server.use(boardIs([makeBoardIssue({ key: 'TKT-1', title: 'Форма входа' })]));
    renderWithProviders('/o/acme/p/TKT/board/issues/TKT-1');
    expect(await screen.findByRole('link', { name: 'Доска' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('opens the active sprint from the «Спринт» tab and marks the tab as current', async () => {
    signedIn();
    const sprint = makeSprint({ name: 'Спринт 1', number: 1, status: 'active' });
    server.use(boardSprintIs(sprint), sprintOverviewIs({ ...makeSprintOverview(), sprint }));
    const { router } = renderWithProviders('/o/acme/p/TKT/backlog');

    await userEvent.click(await screen.findByRole('link', { name: 'Спринт' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1'));
    expect(screen.getByRole('link', { name: 'Спринт' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Бэклог' })).not.toHaveAttribute('aria-current');
  });

  it('marks the «Спринт» tab as current on the page of a planned sprint', async () => {
    signedIn();
    const sprint = makeSprint({ name: 'Спринт 2', number: 2, status: 'planned' });
    server.use(sprintOverviewIs({ ...makeSprintOverview(), sprint }));
    renderWithProviders('/o/acme/p/TKT/sprints/2');

    expect(await screen.findByRole('link', { name: 'Спринт' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // The page of a sprint stays outside the frame of the reports.
    expect(screen.getByRole('link', { name: 'Отчёты' })).not.toHaveAttribute('aria-current');
    expect(screen.queryByRole('heading', { name: 'Отчёты' })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Виды отчётов' })).not.toBeInTheDocument();
  });

  it('marks «Спринт», not «Отчёты», as current on the retro board', async () => {
    signedIn();
    server.use(retroIs());
    renderWithProviders('/o/acme/p/TKT/sprints/1/retro');

    await screen.findByRole('heading', { level: 2, name: 'Ретро: Спринт 1' });
    expect(screen.getByRole('link', { name: 'Спринт' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Отчёты' })).not.toHaveAttribute('aria-current');
  });

  it('marks «Отчёты», not «Спринт», as current on the sprint history', async () => {
    signedIn();
    server.use(sprintHistoryIs([]), startedSprintsAre([]));
    renderWithProviders('/o/acme/p/TKT/sprints');

    const nav = await screen.findByRole('navigation', { name: 'Разделы проекта' });
    const reports = within(nav).getByRole('link', { name: 'Отчёты' });
    expect(reports).toHaveAttribute('aria-current', 'page');
    expect(reports).toHaveAttribute('href', '/o/acme/p/TKT/reports');
    const sprint = within(nav).getByRole('link', { name: 'Спринт' });
    expect(sprint).not.toHaveAttribute('aria-current');
    expect(sprint).toHaveAttribute('href', '/o/acme/p/TKT/sprints/active');
    expect(within(nav).getByRole('link', { name: 'Бэклог' })).not.toHaveAttribute('aria-current');
  });

  it.each(['NOPE', 'BET'])('shows «Проект не найден» for %s', async (key) => {
    signedIn();
    renderWithProviders(`/o/acme/p/${key}/backlog`);
    expect(await screen.findByRole('heading', { name: 'Проект не найден' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'К списку проектов' })).toHaveAttribute(
      'href',
      '/o/acme/projects',
    );
    expect(screen.queryByRole('region', { name: 'Бэклог' })).not.toBeInTheDocument();
  });
});
