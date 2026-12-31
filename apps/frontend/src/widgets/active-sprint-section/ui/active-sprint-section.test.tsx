import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BacklogIssue, BacklogResponse } from '@takt/contracts';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { moveIssueToSection } from '@/entities/issue';
import { IssueDragProvider } from '@/features/rank-issue';
import {
  backlogSectionsAre,
  issueIsMoved,
  labelsAre,
  makeIssue,
  makeSprint,
  makeSprintSection,
} from '@/test/issues';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import {
  makeProject,
  projectDetailIs,
  projectMembersAre,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeSprintOverview, sprintOverviewIs } from '@/test/sprints';
import { makeUser, meAs } from '@/test/users';
import { ActiveSprintSection } from './active-sprint-section';

const ORG = '11111111-1111-4111-8111-111111111111';

function renderSection(canRank = true, url = '/') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: (
          <IssueDragProvider organizationId={ORG} projectKey="TKT">
            <ActiveSprintSection organizationId={ORG} projectKey="TKT" canRank={canRank} />
          </IssueDragProvider>
        ),
      },
    ],
    { initialEntries: [url] },
  );
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

function backlogWithActive(velocity: number | null = null, extra: BacklogIssue[] = []) {
  const active = makeSprint({
    name: 'Спринт 1',
    status: 'active',
    goal: 'Запустить онбординг',
    committedPoints: 8,
    startDate: '2027-01-04',
    endDate: '2027-01-17',
  });
  server.use(
    projectMembersAre([]),
    labelsAre([]),
    backlogSectionsAre(
      [
        makeSprintSection(active, [
          makeIssue({ key: 'TKT-1', storyPoints: 5 }),
          makeIssue({ key: 'TKT-2', storyPoints: 3 }),
          ...extra,
        ]),
        makeSprintSection(makeSprint({ name: 'Спринт 2' })),
        { kind: 'backlog', issues: [] },
      ],
      velocity,
    ),
  );
}

describe('ActiveSprintSection', () => {
  it('shows the name, the mark, the dates, the totals, the goal and the rows', async () => {
    backlogWithActive();
    renderSection();
    const section = await screen.findByRole('region', { name: /Спринт 1/ });
    expect(section).toHaveTextContent('Активный');
    expect(section).toHaveTextContent('4–17 янв.');
    expect(section).toHaveTextContent('2 задачи · 8 SP');
    expect(section).toHaveTextContent('Цель: Запустить онбординг');
    expect(section).toHaveTextContent('TKT-1');
    expect(screen.queryByText('Спринт 2')).toBeNull();
  });

  it('keeps a long name without spaces whole in the heading', async () => {
    const name = 'Ш'.repeat(64);
    server.use(
      projectMembersAre([]),
      labelsAre([]),
      backlogSectionsAre([
        makeSprintSection(makeSprint({ name, status: 'active' })),
        { kind: 'backlog', issues: [] },
      ]),
    );
    renderSection();
    const section = await screen.findByRole('region', { name: new RegExp(name) });
    expect(within(section).getByRole('heading', { level: 2 })).toHaveTextContent(name);
  });

  it('has no start button, velocity and warning even above the velocity', async () => {
    backlogWithActive(5);
    renderSection();
    const section = await screen.findByRole('region', { name: /Спринт 1/ });
    expect(screen.queryByRole('button', { name: 'Начать спринт' })).toBeNull();
    expect(section).not.toHaveTextContent('Velocity');
    expect(screen.queryByText(/превышает среднюю velocity/)).toBeNull();
  });

  it('collapses and expands with aria-expanded', async () => {
    backlogWithActive();
    renderSection();
    const toggle = await screen.findByRole('button', { name: /Спринт 1/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });

  it('shows the commitment and the scope without a delta when they are equal', async () => {
    backlogWithActive();
    renderSection();
    const section = await screen.findByRole('region', { name: /Спринт 1/ });
    expect(section).toHaveTextContent('Коммит: 8 SP · Сейчас: 8 SP');
    expect(section).not.toHaveTextContent('(+');
    expect(section).not.toHaveTextContent('(−');
  });

  it('shows the growth of the scope with a plus', async () => {
    backlogWithActive(null, [makeIssue({ key: 'TKT-3', storyPoints: 3 })]);
    renderSection();
    const section = await screen.findByRole('region', { name: /Спринт 1/ });
    expect(section).toHaveTextContent('Коммит: 8 SP · Сейчас: 11 SP (+3)');
  });

  it('shows the shrinkage of the scope with a minus sign', async () => {
    const active = makeSprint({ name: 'Спринт 1', status: 'active', committedPoints: 8 });
    server.use(
      projectMembersAre([]),
      labelsAre([]),
      backlogSectionsAre([
        makeSprintSection(active, [
          makeIssue({ key: 'TKT-1', storyPoints: 5 }),
          makeIssue({ key: 'TKT-2', storyPoints: null }),
        ]),
        { kind: 'backlog', issues: [] },
      ]),
    );
    renderSection();
    const section = await screen.findByRole('region', { name: /Спринт 1/ });
    expect(section).toHaveTextContent('Коммит: 8 SP · Сейчас: 5 SP (\u22123)');
  });

  it('keeps the commitment line while a filter narrows the rows', async () => {
    server.use(
      projectMembersAre([]),
      labelsAre([]),
      backlogSectionsAre([
        makeSprintSection(makeSprint({ name: 'Спринт 1', status: 'active', committedPoints: 8 }), [
          makeIssue({ key: 'TKT-1', storyPoints: 5, type: 'bug' }),
          makeIssue({ key: 'TKT-2', storyPoints: 3 }),
        ]),
        { kind: 'backlog', issues: [] },
      ]),
    );
    renderSection(true, '/?type=bug');
    const section = await screen.findByRole('region', { name: /Спринт 1/ });
    await screen.findByText('TKT-1');
    expect(section).toHaveTextContent('1 из 2 задач · 5 SP');
    expect(section).toHaveTextContent('Коммит: 8 SP · Сейчас: 8 SP');
    expect(screen.queryByText('TKT-2')).toBeNull();
  });

  it('shows rows with the handle and the menu to a user who can rank', async () => {
    backlogWithActive();
    renderSection();
    await screen.findByText('TKT-1');
    expect(screen.getByRole('button', { name: 'Переместить TKT-1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Действия с задачей TKT-1' })).toBeInTheDocument();
  });

  it('shows rows without the handle and the menu to a viewer', async () => {
    backlogWithActive();
    renderSection(false);
    await screen.findByText('TKT-1');
    expect(screen.queryByRole('button', { name: 'Переместить TKT-1' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Действия с задачей TKT-1' })).toBeNull();
  });

  it('reorders rows with Alt+ArrowUp', async () => {
    const sprint = makeSprint({ name: 'Спринт 1', status: 'active', committedPoints: 8 });
    const sections = [
      makeSprintSection(sprint, [
        makeIssue({ key: 'TKT-1', storyPoints: 5 }),
        makeIssue({ key: 'TKT-2', storyPoints: 3 }),
      ]),
      { kind: 'backlog' as const, issues: [] },
    ];
    let backlog: BacklogResponse = { sections, velocity: null, velocitySprints: 0 };
    server.use(
      projectMembersAre([]),
      labelsAre([]),
      backlogSectionsAre(sections),
      issueIsMoved((issueId, request) => {
        backlog = moveIssueToSection(backlog, { issueId, ...request });
        server.use(backlogSectionsAre(backlog.sections));
      }),
    );
    renderSection();
    const row = (await screen.findByText('TKT-2')).closest('li')!;
    row.focus();
    await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
    await waitFor(() =>
      expect(
        screen.getAllByRole('listitem').map((item) => /TKT-\d/.exec(item.textContent ?? '')?.[0]),
      ).toEqual(['TKT-2', 'TKT-1']),
    );
  });

  it('shows the section with the goal to a user who cannot rank', async () => {
    backlogWithActive();
    renderSection(false);
    const section = await screen.findByRole('region', { name: /Спринт 1/ });
    expect(section).toHaveTextContent('Активный');
    expect(section).toHaveTextContent('Цель: Запустить онбординг');
  });

  it('shows nothing when no sprint is active', async () => {
    server.use(
      projectMembersAre([]),
      labelsAre([]),
      backlogSectionsAre([makeSprintSection(makeSprint()), { kind: 'backlog', issues: [] }]),
    );
    renderSection();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByText('Активный')).toBeNull();
  });

  it('leads a viewer to the page of the active sprint from the «Страница спринта» link', async () => {
    const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
    const tkt = makeProject({ key: 'TKT', name: 'Takt' });
    const sprint = makeSprint({ name: 'Спринт 1', number: 1, status: 'active' });
    server.use(
      meAs(makeUser()),
      organizationsAre([acme]),
      visitsAccepted(),
      organizationDetailIs(makeOrganizationDetail(acme)),
      projectsAre([tkt]),
      projectDetailIs(tkt, { role: 'viewer', scrumRole: null, permissions: ['view'] }),
      projectVisitsAccepted(),
      projectMembersAre([]),
      labelsAre([]),
      backlogSectionsAre([makeSprintSection(sprint), { kind: 'backlog', issues: [] }]),
      sprintOverviewIs({ ...makeSprintOverview(), sprint }),
    );
    const { router } = renderWithProviders('/o/acme/p/TKT/backlog');

    await userEvent.click(await screen.findByRole('link', { name: 'Страница спринта «Спринт 1»' }));

    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1');
  });
});
