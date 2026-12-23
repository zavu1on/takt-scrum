import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ProjectAccess, SprintOverviewResponse } from '@takt/contracts';
import { delay, http, HttpResponse } from 'msw';
import { onTestFinished } from 'vitest';
import { backlogIs, labelsAre, makeBoardIssue } from '@/test/issues';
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
import {
  makeScopeChange,
  makeSprintOverview,
  sprintDefaultsAre,
  sprintHistoryIs,
  sprintIsCompleted,
  sprintOverviewFails,
  sprintOverviewIs,
} from '@/test/sprints';
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });
const VIEWER: ProjectAccess = { role: 'viewer', scrumRole: null, permissions: ['view'] };

function signedIn(overview = makeSprintOverview(), access: ProjectAccess = LEAD_ACCESS) {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, access),
    projectVisitsAccepted(),
    sprintOverviewIs(overview),
  );
}

const open = (number = 1) => renderWithProviders(`/o/acme/p/TKT/sprints/${number}`);

const title = () => screen.findByRole('heading', { level: 2, name: 'Спринт 1' });

describe('ProjectSprintPage', () => {
  afterEach(() => vi.useRealTimers());

  it('shows the name, status, dates and goal of the active sprint', async () => {
    signedIn();
    open();
    await title();
    expect(screen.getByText('Активный')).toBeInTheDocument();
    expect(screen.getByText('4–17 янв.')).toBeInTheDocument();
    expect(screen.getByText('Запустить онбординг')).toBeInTheDocument();
  });

  it('shows the same page to a Viewer', async () => {
    signedIn(makeSprintOverview(), VIEWER);
    open();
    await title();
    expect(screen.getByText('Активный')).toBeInTheDocument();
    expect(screen.getByText('Запустить онбординг')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Открыть доску' })).toBeInTheDocument();
  });

  it('shows the progress by issues and points', async () => {
    signedIn(
      makeSprintOverview({
        progress: { issues: 3, doneIssues: 1, points: 8, donePoints: 5, unestimatedIssues: 0 },
      }),
    );
    open();
    await title();
    expect(screen.getByText('Задачи: 1 из 3')).toBeInTheDocument();
    expect(screen.getByText('SP: 5 из 8')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Задачи: 1 из 3' })).toHaveAttribute(
      'aria-valuenow',
      '1',
    );
    expect(screen.getByRole('progressbar', { name: 'SP: 5 из 8' })).toHaveAttribute(
      'aria-valuenow',
      '5',
    );
  });

  it('leaves the points indicator empty when no issue is estimated', async () => {
    signedIn(
      makeSprintOverview({
        progress: { issues: 2, doneIssues: 0, points: 0, donePoints: 0, unestimatedIssues: 2 },
      }),
    );
    open();
    await title();
    expect(screen.getByText('Задачи: 0 из 2')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'SP: 0 из 0' })).toHaveAttribute(
      'aria-valuenow',
      '0',
    );
  });

  it('shows the days left by the date in the time zone of the organization', async () => {
    // 10 January 21:30 UTC is already 11 January in Europe/Moscow.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-10T21:30:00Z') });
    signedIn();
    open();
    expect(await screen.findByText('Осталось 6 дн.')).toBeInTheDocument();
  });

  it('opens the board of the project', async () => {
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/board', () =>
        HttpResponse.json({ sprint: null, issues: [] }),
      ),
      backlogIs([]),
      projectMembersAre([]),
      labelsAre([]),
    );
    const { router } = open();
    await userEvent.click(await screen.findByRole('link', { name: 'Открыть доску' }));
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board');
  });

  it.each(['planned', 'active', 'completed'] as const)(
    'leads to the history from the page of a %s sprint',
    async (status) => {
      const overview = makeSprintOverview();
      signedIn({ ...overview, sprint: { ...overview.sprint, status } }, VIEWER);
      server.use(sprintHistoryIs([]));
      const { router } = open();
      await userEvent.click(await screen.findByRole('link', { name: 'История спринтов' }));
      expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints');
    },
  );

  it('shows a skeleton while the sprint loads', async () => {
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/sprints/:sprintNumber', async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    const { container } = open();
    await screen.findByRole('navigation', { name: 'Разделы проекта' });
    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
  });

  it('retries after a failed load', async () => {
    signedIn();
    server.use(sprintOverviewFails(500));
    open();
    expect(await screen.findByText('Не удалось загрузить спринт')).toBeInTheDocument();
    server.use(sprintOverviewIs(makeSprintOverview()));
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await title()).toBeInTheDocument();
    expect(screen.queryByText('Не удалось загрузить спринт')).not.toBeInTheDocument();
  });

  it('says that there is no sprint with this number and leads to the backlog', async () => {
    signedIn();
    server.use(sprintOverviewFails(404, 'SPRINT_NOT_FOUND'), backlogIs([]));
    const { router } = open(99);
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Спринт не найден' }),
    ).toBeInTheDocument();
    // The project header stays above the message.
    expect(screen.getByRole('heading', { level: 1, name: 'TKT · Takt' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'К бэклогу' }));
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
  });

  // `defaults` is another route of the API, so the segment must never reach the server.
  it.each(['defaults', '0', '1.5', 'abc'])(
    'says «Спринт не найден» for «%s» and requests no sprint',
    async (segment) => {
      signedIn();
      const sprintRequests: string[] = [];
      const record = ({ request }: { request: Request }) => {
        if (request.url.includes('/sprints/')) sprintRequests.push(request.url);
      };
      server.events.on('request:start', record);
      onTestFinished(() => server.events.removeListener('request:start', record));

      renderWithProviders(`/o/acme/p/TKT/sprints/${segment}`);

      expect(
        await screen.findByRole('heading', { level: 2, name: 'Спринт не найден' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'К бэклогу' })).toHaveAttribute(
        'href',
        '/o/acme/p/TKT/backlog',
      );
      expect(sprintRequests).toEqual([]);
    },
  );

  it.each([
    [11, 'Коммит: 8 SP · Сейчас: 11 SP (+3)'],
    [8, 'Коммит: 8 SP · Сейчас: 8 SP'],
  ])('compares the commitment of 8 SP with %i SP now', async (points, line) => {
    const overview = makeSprintOverview();
    signedIn({
      ...overview,
      sprint: { ...overview.sprint, committedPoints: 8 },
      progress: { ...overview.progress!, issues: 2, points },
    });
    open();
    await title();
    const section = screen.getByRole('region', { name: 'Изменения скоупа' });
    expect(within(section).getByText(line)).toBeInTheDocument();
  });

  const logItems = () =>
    within(screen.getByRole('region', { name: 'Изменения скоупа' })).getAllByRole('listitem');

  it('lists the changes as the server sends them, from the newest', async () => {
    signedIn(
      makeSprintOverview({
        scopeChanges: [
          makeScopeChange({
            kind: 'removed',
            issue: { key: 'TKT-1', title: 'Первая', deleted: false },
            pointsBefore: 5,
            pointsAfter: null,
            occurredAt: '2027-01-07T10:00:00.000Z',
          }),
          makeScopeChange({
            kind: 'estimate_changed',
            issue: { key: 'TKT-2', title: 'Вторая', deleted: false },
            pointsBefore: 3,
            pointsAfter: 5,
          }),
          makeScopeChange({
            kind: 'added',
            issue: { key: 'TKT-3', title: 'Третья', deleted: false },
            pointsAfter: 3,
          }),
        ],
      }),
    );
    const { router } = open();
    await title();
    const [removed, estimated, added] = logItems();
    expect(removed).toHaveTextContent('Убрана, 5 SP');
    expect(removed).toHaveTextContent('Первая');
    expect(removed).toHaveTextContent('Анна');
    expect(removed!.querySelector('time')).toHaveAttribute('datetime', '2027-01-07T10:00:00.000Z');
    expect(removed!.querySelector('time')).toHaveTextContent('2027');
    expect(estimated).toHaveTextContent('Оценка: 3 → 5 SP');
    expect(added).toHaveTextContent('Добавлена, 3 SP');
    expect(within(estimated!).getByRole('link', { name: 'TKT-2' })).toHaveAttribute(
      'href',
      '/o/acme/p/TKT/issues/TKT-2',
    );
    expect(within(added!).getByRole('link', { name: 'TKT-3' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1');
  });

  it('shows an empty estimate in the changes', async () => {
    const issue = { key: 'TKT-5', title: 'Пятая', deleted: false };
    signedIn(
      makeSprintOverview({
        scopeChanges: [
          makeScopeChange({ kind: 'estimate_changed', issue, pointsBefore: null, pointsAfter: 2 }),
          makeScopeChange({ kind: 'added', issue, pointsAfter: null }),
          makeScopeChange({ kind: 'removed', issue, pointsBefore: null, pointsAfter: null }),
        ],
      }),
    );
    open();
    await title();
    const [estimated, added, removed] = logItems();
    expect(estimated).toHaveTextContent('Оценка: — → 2 SP');
    expect(added).toHaveTextContent('Добавлена, без оценки');
    expect(removed).toHaveTextContent('Убрана, без оценки');
  });

  it('shows a deleted issue without a link', async () => {
    signedIn(
      makeSprintOverview({
        scopeChanges: [
          makeScopeChange({ issue: { key: 'TKT-2', title: 'Вторая', deleted: true } }),
        ],
      }),
    );
    open();
    await title();
    const [item] = logItems();
    expect(item).toHaveTextContent('TKT-2');
    expect(item).toHaveTextContent('Вторая');
    expect(within(item!).queryByRole('link')).not.toBeInTheDocument();
  });

  it('names a deleted author «Удалённый пользователь»', async () => {
    signedIn(makeSprintOverview({ scopeChanges: [makeScopeChange({ actor: null })] }));
    open();
    await title();
    expect(logItems()[0]).toHaveTextContent('Удалённый пользователь');
  });

  it('says that the scope has not changed', async () => {
    signedIn();
    open();
    await title();
    const section = screen.getByRole('region', { name: 'Изменения скоупа' });
    expect(within(section).getByText('Скоуп не менялся')).toBeInTheDocument();
    expect(within(section).queryByRole('list')).not.toBeInTheDocument();
  });

  const plannedOverview = (
    progress: Partial<NonNullable<SprintOverviewResponse['progress']>> = {},
    velocity: number | null = 20,
  ) => {
    const overview = makeSprintOverview({ velocity });
    return {
      ...overview,
      sprint: {
        ...overview.sprint,
        name: 'Спринт 2',
        number: 2,
        status: 'planned' as const,
        goal: null,
        committedPoints: null,
      },
      progress: { ...overview.progress!, issues: 2, points: 13, ...progress },
    };
  };

  async function openChecklist(overview: SprintOverviewResponse) {
    signedIn(overview);
    const view = open(2);
    await screen.findByRole('heading', { level: 2, name: 'Спринт 2' });
    const checklist = screen.getByRole('region', { name: 'Готовность спринта' });
    return { ...view, items: within(checklist).getAllByRole('listitem') };
  }

  const texts = (items: HTMLElement[]) => items.map((item) => item.textContent);

  it('marks all items of a ready sprint as done', async () => {
    const { items } = await openChecklist(plannedOverview());
    expect(texts(items)).toEqual([
      'Выполнено: В спринте есть задачи',
      'Выполнено: Все задачи оценены',
      'Выполнено: Сумма SP в пределах velocity13 SP при velocity 20 SP',
    ]);
    expect(screen.getByText('Запланирован')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Начать спринт' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Изменения скоупа' })).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Открыть доску' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Осталось/)).not.toBeInTheDocument();
  });

  it('marks the first two items of an empty sprint as not done', async () => {
    const { items } = await openChecklist(plannedOverview({ issues: 0, points: 0 }, null));
    expect(texts(items)).toEqual([
      'Не выполнено: В спринте есть задачи',
      'Не выполнено: Все задачи оценены',
    ]);
  });

  it('counts the issues without an estimate', async () => {
    const { items } = await openChecklist(
      plannedOverview({ issues: 3, points: 5, unestimatedIssues: 2 }),
    );
    expect(items[1]).toHaveTextContent('Не выполнено: Все задачи оцененыБез оценки: 2');
  });

  it.each([
    [24, 'Не выполнено'],
    [23, 'Выполнено'],
  ])('shows %i SP against velocity 20 as «%s»', async (points, state) => {
    const { items } = await openChecklist(plannedOverview({ points }));
    expect(items[2]!.textContent).toBe(
      `${state}: Сумма SP в пределах velocity${points} SP при velocity 20 SP`,
    );
  });

  it('leads to the backlog', async () => {
    const { router } = await openChecklist(plannedOverview());
    server.use(backlogIs([]));
    await userEvent.click(screen.getByRole('link', { name: 'К бэклогу' }));
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
  });

  const completedOverview = (completedPoints: number | null) => {
    const overview = makeSprintOverview({
      completedPoints,
      progress: null,
      velocity: 5,
      scopeChanges: [makeScopeChange()],
    });
    return {
      ...overview,
      sprint: { ...overview.sprint, status: 'completed' as const, committedPoints: 8 },
    };
  };

  it('shows only the result and the scope log of a completed sprint', async () => {
    signedIn(completedOverview(5));
    open();
    await title();
    expect(screen.getByText('Завершён')).toBeInTheDocument();
    expect(screen.getByText('Коммит: 8 SP · Выполнено: 5 SP')).toBeInTheDocument();
    expect(logItems()).toHaveLength(1);
    expect(screen.queryByText(/Сейчас:/)).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByText(/Осталось|Последний день|Срок вышел/)).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Готовность спринта' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Открыть доску' })).not.toBeInTheDocument();
  });

  it('shows no completed points as 0', async () => {
    signedIn(completedOverview(null));
    open();
    await title();
    expect(screen.getByText('Коммит: 8 SP · Выполнено: 0 SP')).toBeInTheDocument();
  });
});

describe('ProjectSprintPage: completion of the sprint', () => {
  const SCRUM_MASTER: ProjectAccess = {
    role: 'member',
    scrumRole: 'scrum_master',
    permissions: ['view', 'comment', 'edit_issues', 'move_issues', 'manage_sprints'],
  };
  const DEVELOPER: ProjectAccess = {
    role: 'member',
    scrumRole: 'developer',
    permissions: ['view', 'comment', 'edit_issues', 'move_issues'],
  };
  const completeButton = () => screen.queryByRole('button', { name: 'Завершить спринт' });

  it.each([
    ['a Lead', LEAD_ACCESS],
    ['a Scrum Master', SCRUM_MASTER],
  ])('shows «Завершить спринт» to %s', async (_, access) => {
    signedIn(makeSprintOverview(), access);
    open();
    expect(await screen.findByRole('button', { name: 'Завершить спринт' })).toBeInTheDocument();
  });

  async function loaded(view: ReturnType<typeof open>) {
    await screen.findByRole('heading', { level: 2 });
    // The permissions come with the project, so wait for it before looking for the button.
    await waitFor(() => expect(view.queryClient.isFetching()).toBe(0));
  }

  it.each([
    ['a Developer', DEVELOPER],
    ['a Viewer', VIEWER],
  ])('hides «Завершить спринт» from %s', async (_, access) => {
    signedIn(makeSprintOverview(), access);
    await loaded(open());
    expect(completeButton()).not.toBeInTheDocument();
  });

  it.each(['planned', 'completed'] as const)(
    'has no «Завершить спринт» on a %s sprint',
    async (status) => {
      const overview = makeSprintOverview();
      signedIn({ ...overview, sprint: { ...overview.sprint, status } });
      await loaded(open());
      expect(completeButton()).not.toBeInTheDocument();
    },
  );

  it('shows the completed sprint on the same page after the completion', async () => {
    const overview = makeSprintOverview();
    const sprint = { ...overview.sprint, committedPoints: 8 };
    const issues = [makeBoardIssue({ key: 'TKT-2', status: 'in_progress', storyPoints: 3 })];
    let completed = false;
    signedIn();
    server.use(
      // Before the overview: its path `sprints/:sprintNumber` also matches `sprints/defaults`.
      sprintDefaultsAre({ number: 2, startDate: '2027-01-18', endDate: '2027-01-31' }),
      http.get('*/api/organizations/:orgId/projects/:key/sprints/:sprintNumber', () =>
        HttpResponse.json(
          completed
            ? {
                ...overview,
                sprint: { ...sprint, status: 'completed' },
                completedPoints: 0,
                progress: null,
              }
            : { ...overview, sprint },
        ),
      ),
      http.get('*/api/organizations/:orgId/projects/:key/board', () =>
        HttpResponse.json({ sprint, issues }),
      ),
      backlogIs([]),
      sprintIsCompleted(sprint, () => {
        completed = true;
      }),
    );
    const { router } = open();
    await userEvent.click(await screen.findByRole('button', { name: 'Завершить спринт' }));
    const dialog = await screen.findByRole('dialog', { name: 'Завершить «Спринт 1»' });
    await userEvent.click(await within(dialog).findByRole('radio', { name: /В новый спринт/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Завершить спринт' }));

    expect(await screen.findByText('Завершён')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(completeButton()).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1');
  });
});

describe('ProjectSprintPage: someone else completes the sprint while the dialog is open', () => {
  it('says that the sprint is already completed after a refetch', async () => {
    const overview = makeSprintOverview();
    const server_ = { completed: false };
    signedIn();
    server.use(
      sprintDefaultsAre({ number: 2, startDate: '2027-01-18', endDate: '2027-01-31' }),
      http.get('*/api/organizations/:orgId/projects/:key/sprints/:sprintNumber', () =>
        HttpResponse.json(
          server_.completed
            ? { ...overview, sprint: { ...overview.sprint, status: 'completed' }, progress: null }
            : overview,
        ),
      ),
      http.get('*/api/organizations/:orgId/projects/:key/board', () =>
        HttpResponse.json(
          server_.completed
            ? { sprint: null, issues: [] }
            : { sprint: overview.sprint, issues: [] },
        ),
      ),
      backlogIs([]),
    );
    const { queryClient } = open();
    await userEvent.click(await screen.findByRole('button', { name: 'Завершить спринт' }));
    const dialog = await screen.findByRole('dialog', { name: 'Завершить «Спринт 1»' });
    await within(dialog).findByText(/^Коммит:/);
    server_.completed = true;
    // What a focus of the window does: every query on the screen is read again.
    void queryClient.invalidateQueries();

    expect(await screen.findByText('Спринт уже завершён')).toBeInTheDocument();
    expect(await screen.findByText('Завершён')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
