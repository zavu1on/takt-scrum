import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ProjectAccess, SprintOverviewResponse } from '@takt/contracts';
import { delay, http, HttpResponse } from 'msw';
import { onTestFinished } from 'vitest';
import {
  CHECK_IN_DRAFT_PATH,
  checkInDraftFails,
  checkInDraftIs,
  checkInIsAccepted,
  checkInSendFails,
  MY_CHECK_IN_PATH,
  makeCheckIn,
  myCheckInFails,
  myCheckInIs,
} from '@/test/check-ins';
import { checkInKeys } from '@/entities/check-in';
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

describe('ProjectSprintPage: check-in', () => {
  const checkInButton = () => screen.queryByRole('button', { name: 'Чек-ин' });
  const answers = () => screen.queryByRole('region', { name: 'Мой чек-ин' });

  it('offers the check-in of an active sprint before it is sent', async () => {
    signedIn();
    server.use(myCheckInIs());
    open();
    expect(await screen.findByRole('button', { name: 'Чек-ин' })).toBeInTheDocument();
    expect(answers()).not.toBeInTheDocument();
  });

  async function loaded(view: ReturnType<typeof open>) {
    await screen.findByRole('heading', { level: 2 });
    await waitFor(() => expect(view.queryClient.isFetching()).toBe(0));
  }

  it('has neither the button nor the answers for a Viewer', async () => {
    signedIn(makeSprintOverview(), VIEWER);
    server.use(myCheckInIs({ checkIn: makeCheckIn() }));
    await loaded(open());
    expect(checkInButton()).not.toBeInTheDocument();
    expect(answers()).not.toBeInTheDocument();
  });

  it('shows the answers of today instead of the button', async () => {
    signedIn();
    server.use(myCheckInIs({ canCheckIn: false, checkIn: makeCheckIn() }));
    open();
    const section = await screen.findByRole('region', { name: 'Мой чек-ин' });
    expect(within(section).getByText('Сделал форму входа')).toBeInTheDocument();
    expect(within(section).getByText('Описать API')).toBeInTheDocument();
    expect(within(section).getByText('Жду доступ к серверу')).toBeInTheDocument();
    expect(within(section).getByText('🙂 4 из 5')).toBeInTheDocument();
    expect(within(section).queryByRole('button')).not.toBeInTheDocument();
    expect(checkInButton()).not.toBeInTheDocument();
  });

  it.each(['planned', 'completed'] as const)(
    'has neither the button nor the answers on a %s sprint',
    async (status) => {
      const overview = makeSprintOverview();
      signedIn({ ...overview, sprint: { ...overview.sprint, status } });
      server.use(myCheckInIs({ checkIn: makeCheckIn() }));
      await loaded(open());
      expect(checkInButton()).not.toBeInTheDocument();
      expect(answers()).not.toBeInTheDocument();
    },
  );

  it('says that there are no blockers', async () => {
    signedIn();
    server.use(myCheckInIs({ canCheckIn: false, checkIn: makeCheckIn({ blockersText: null }) }));
    open();
    const section = await screen.findByRole('region', { name: 'Мой чек-ин' });
    expect(within(section).getByText('Блокеров нет')).toBeInTheDocument();
  });

  it('has no button on a day that is not a working one', async () => {
    signedIn();
    server.use(myCheckInIs({ canCheckIn: false }));
    await loaded(open());
    expect(checkInButton()).not.toBeInTheDocument();
    expect(answers()).not.toBeInTheDocument();
  });

  it('keeps the page without the button when the state of the check-in does not load', async () => {
    signedIn();
    server.use(myCheckInFails(500));
    await loaded(open());
    expect(screen.getByRole('heading', { level: 2, name: 'Спринт 1' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Открыть доску' })).toBeInTheDocument();
    expect(checkInButton()).not.toBeInTheDocument();
    expect(answers()).not.toBeInTheDocument();
  });

  it('shows a skeleton in place of the button while the state loads', async () => {
    signedIn();
    server.use(
      http.get(MY_CHECK_IN_PATH, async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    const { container } = open();
    await screen.findByRole('heading', { level: 2, name: 'Спринт 1' });
    await waitFor(() => expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument());
    expect(checkInButton()).not.toBeInTheDocument();
  });
});

const submit = (form: ReturnType<typeof within>) =>
  userEvent.click(form.getByRole('button', { name: 'Отправить' }));

const doneField = (form: ReturnType<typeof within>) =>
  form.getByRole('textbox', { name: 'Что сделал' });

async function fill(form: ReturnType<typeof within>, fields: Record<string, string>) {
  for (const [name, text] of Object.entries(fields)) {
    await userEvent.type(form.getByRole('textbox', { name }), text);
  }
  await userEvent.click(form.getByRole('radio', { name: '4 из 5' }));
}

describe('ProjectSprintPage: check-in form', () => {
  async function openForm(...handlers: Parameters<typeof server.use>) {
    signedIn();
    // Within one call the first matching handler wins, so those of the test go first.
    server.use(...handlers, myCheckInIs());
    const view = open();
    await userEvent.click(await screen.findByRole('button', { name: 'Чек-ин' }));
    const dialog = await screen.findByRole('dialog', { name: 'Чек-ин' });
    const form = within(dialog);
    const field = (name: string) => form.findByRole('textbox', { name });
    await field('Что сделал');
    return { ...view, dialog, form, field };
  }

  it('opens with three fields and no confidence chosen', async () => {
    const { dialog, form, field } = await openForm();
    expect(dialog).toHaveAccessibleDescription('Спринт 1');
    expect(await field('Что планирую')).toBeInTheDocument();
    expect(await field('Блокеры')).toBeInTheDocument();
    const scale = form.getByRole('radiogroup', { name: 'Уверенность в спринте' });
    const options = within(scale).getAllByRole('radio');
    expect(options.map((option) => option.getAttribute('aria-label'))).toEqual(
      [1, 2, 3, 4, 5].map((value) => `${value} из 5`),
    );
    options.forEach((option) => expect(option).not.toBeChecked());
    expect(scale).toHaveTextContent('😣1😕2😐3🙂4😄5');
  });

  it('chooses a confidence with the arrow keys', async () => {
    const { form } = await openForm();
    const user = userEvent.setup();
    const option = (value: number) => form.getByRole('radio', { name: `${value} из 5` });
    // Tab from the last text field reaches the scale.
    await user.click(form.getByRole('textbox', { name: 'Блокеры' }));
    await user.tab();
    expect(option(1)).toHaveFocus();
    // The key is held, because the radio group selects on focus only while an arrow is down.
    for (const value of [2, 3, 4]) {
      await user.keyboard('{ArrowRight>}');
      await waitFor(() => expect(option(value)).toHaveFocus());
      await user.keyboard('{/ArrowRight}');
    }
    expect(option(4)).toBeChecked();
  });

  /** The requests that send a check-in from now to the end of the test. */
  function recordSends() {
    const sends: string[] = [];
    const record = ({ request }: { request: Request }) => {
      if (request.method === 'POST' && request.url.endsWith('/check-ins')) sends.push(request.url);
    };
    server.events.on('request:start', record);
    onTestFinished(() => server.events.removeListener('request:start', record));
    return sends;
  }

  it('names every empty required field and sends nothing', async () => {
    const sends = recordSends();
    const { form } = await openForm();
    await submit(form);
    expect(await form.findByText('Напишите, что вы сделали')).toBeInTheDocument();
    expect(form.getByText('Напишите, что вы планируете')).toBeInTheDocument();
    expect(form.getByText('Выберите уверенность')).toBeInTheDocument();
    expect(form.getByRole('textbox', { name: 'Что сделал' })).toBeInvalid();
    expect(form.getByRole('textbox', { name: 'Блокеры' })).toBeValid();
    await waitFor(() => expect(doneField(form)).toHaveFocus());
    expect(sends).toEqual([]);
  });

  it('focuses the scale when only the confidence is missing', async () => {
    const { form } = await openForm();
    await userEvent.type(doneField(form), 'Сделал форму входа');
    await userEvent.type(form.getByRole('textbox', { name: 'Что планирую' }), 'Описать API');
    await submit(form);
    expect(await form.findByText('Выберите уверенность')).toBeInTheDocument();
    await waitFor(() => expect(form.getByRole('radio', { name: '1 из 5' })).toHaveFocus());
  });

  it('closes the form when the history jumps to another cached sprint', async () => {
    const first = makeSprintOverview();
    const second = makeSprintOverview({
      sprint: {
        ...first.sprint,
        id: '6d2e3f63-7b1b-4b4c-8e72-000000000702',
        number: 2,
        name: 'Спринт 2',
      },
    });
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/sprints/:sprintNumber', ({ params }) =>
        HttpResponse.json(params.sprintNumber === '2' ? second : first),
      ),
      myCheckInIs(),
    );
    const sprintTitle = (name: string) => screen.findByRole('heading', { level: 2, name });
    const openDialog = async () => {
      await userEvent.click(await screen.findByRole('button', { name: 'Чек-ин' }));
      const form = within(await screen.findByRole('dialog', { name: 'Чек-ин' }));
      await form.findByRole('textbox', { name: 'Что сделал' });
      return form;
    };
    const { router } = open(2);
    await sprintTitle('Спринт 2');
    await screen.findByRole('button', { name: 'Чек-ин' });
    await act(() => router.navigate('/o/acme/p/TKT/sprints/1'));
    await sprintTitle('Спринт 1');
    await userEvent.type(doneField(await openDialog()), 'Ответ первого спринта');

    await act(() => router.navigate(-1));

    // The open dialog hides the page from the accessibility tree.
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Спринт 2', hidden: true }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const form = await openDialog();
    expect(doneField(form)).toHaveValue('');
  });

  it('rejects a text longer than 2000 characters and sends nothing', async () => {
    const sends = recordSends();
    const { form } = await openForm();
    await userEvent.click(form.getByRole('textbox', { name: 'Блокеры' }));
    await userEvent.paste('б'.repeat(2001));
    await submit(form);
    expect(await form.findByText('Не длиннее 2000 символов')).toBeInTheDocument();
    expect(form.getByRole('textbox', { name: 'Блокеры' })).toBeInvalid();
    expect(sends).toEqual([]);
  });

  const MOVED = [
    { key: 'TKT-2', title: 'Описать API', status: 'in_progress' as const },
    { key: 'TKT-1', title: 'Форма входа', status: 'done' as const },
  ];
  const PREFILL = 'TKT-2 Описать API (In Progress)\nTKT-1 Форма входа (Done)';

  it('starts «Что сделал» with the issues of the previous working day', async () => {
    const { form } = await openForm(checkInDraftIs(MOVED));
    expect(form.getByRole('textbox', { name: 'Что сделал' })).toHaveValue(PREFILL);
    expect(form.getByRole('textbox', { name: 'Что планирую' })).toHaveValue('');
    expect(form.getByRole('textbox', { name: 'Блокеры' })).toHaveValue('');
  });

  it('leaves «Что сделал» empty without moved issues', async () => {
    const { form } = await openForm(checkInDraftIs([]));
    expect(doneField(form)).toHaveValue('');
    expect(form.queryByText('Не удалось подставить задачи')).not.toBeInTheDocument();
  });

  it('keeps only the first whole lines of too many issues', async () => {
    const issues = [1, 2, 3].map((number) => ({
      key: `TKT-${number}`,
      title: 'я'.repeat(984),
      status: 'done' as const,
    }));
    const { form } = await openForm(checkInDraftIs(issues));
    const lines = issues.map((issue) => `${issue.key} ${issue.title} (Done)`);
    expect(doneField(form)).toHaveValue(`${lines[0]}\n${lines[1]}`);
  });

  it('shows a skeleton until the issues load', async () => {
    signedIn();
    server.use(
      myCheckInIs(),
      http.get(CHECK_IN_DRAFT_PATH, async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Чек-ин' }));
    const dialog = await screen.findByRole('dialog', { name: 'Чек-ин' });
    expect(dialog.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('says that the issues did not load and leaves the form usable', async () => {
    const { form } = await openForm(checkInDraftFails(500), ...checkInIsAccepted());
    expect(form.getByText('Не удалось подставить задачи')).toBeInTheDocument();
    expect(doneField(form)).toHaveValue('');
    await fill(form, { 'Что сделал': 'Разобрал почту', 'Что планирую': 'Описать API' });
    expect(doneField(form)).toHaveValue('Разобрал почту');
    await submit(form);
    expect(await screen.findByText('Чек-ин отправлен')).toBeInTheDocument();
  });

  it.each([
    ['loaded issues', () => checkInDraftIs(MOVED), PREFILL],
    ['failed issues', () => checkInDraftFails(500), ''],
  ])('keeps the typed text when %s are read again', async (_, first, initial) => {
    const { form, queryClient } = await openForm(first());
    expect(doneField(form)).toHaveValue(initial);
    await userEvent.type(doneField(form), ' Помог Анне');
    let reads = 0;
    server.use(
      http.get(CHECK_IN_DRAFT_PATH, async () => {
        reads += 1;
        await delay(20);
        return HttpResponse.json({
          issues: [{ key: 'TKT-9', title: 'Новая', status: 'review' }],
        });
      }),
    );
    // What a focus of the window does: every query on the screen is read again.
    await queryClient.invalidateQueries();
    expect(reads).toBe(1);
    expect(doneField(form)).toHaveValue(`${initial} Помог Анне`);
  });

  it('reads the issues again on every opening', async () => {
    const { form } = await openForm(checkInDraftIs([]));
    expect(doneField(form)).toHaveValue('');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const button = screen.getByRole('button', { name: 'Чек-ин' });
    expect(button).toHaveFocus();
    server.use(checkInDraftIs(MOVED));
    await userEvent.click(button);
    const dialog = await screen.findByRole('dialog', { name: 'Чек-ин' });
    expect(await within(dialog).findByRole('textbox', { name: 'Что сделал' })).toHaveValue(PREFILL);
  });

  it('sends the edited prefill, the confidence and no blockers as null', async () => {
    const sent: unknown[] = [];
    const { form } = await openForm(
      checkInDraftIs(MOVED),
      ...checkInIsAccepted((request) => sent.push(request)),
    );
    await fill(form, {
      'Что сделал': '\nПомог Анне с тестами',
      'Что планирую': 'Описать API',
      Блокеры: '   ',
    });
    await submit(form);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({
      doneText: `${PREFILL}\nПомог Анне с тестами`,
      planText: 'Описать API',
      blockersText: null,
      confidence: 4,
    });
  });

  const FILLED = { 'Что сделал': 'Сделал форму входа', 'Что планирую': 'Описать API' };

  it('closes the form and shows the answers in place of the button at once', async () => {
    const { form } = await openForm(...checkInIsAccepted());
    // The refetch never answers, so the answers can only come from the response of the request.
    server.use(
      http.get(MY_CHECK_IN_PATH, async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    await fill(form, FILLED);
    await submit(form);
    expect(await screen.findByText('Чек-ин отправлен')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Чек-ин' })).not.toBeInTheDocument();
    const section = screen.getByRole('region', { name: 'Мой чек-ин' });
    expect(within(section).getByText('Сделал форму входа')).toBeInTheDocument();
    expect(within(section).getByText('Блокеров нет')).toBeInTheDocument();
    const heading = within(section).getByRole('heading', { name: 'Мой чек-ин' });
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it('can be neither closed nor sent again while the request runs', async () => {
    const sends = recordSends();
    const { form } = await openForm(
      http.post(
        '*/api/organizations/:orgId/projects/:key/sprints/:sprintId/check-ins',
        async () => {
          await delay('infinite');
          return HttpResponse.json({});
        },
      ),
    );
    await fill(form, FILLED);
    await submit(form);
    await waitFor(() => expect(form.getByRole('button', { name: 'Отправить' })).toBeDisabled());
    await userEvent.keyboard('{Escape}');
    await submit(form);
    expect(screen.getByRole('dialog', { name: 'Чек-ин' })).toBeInTheDocument();
    expect(form.getByRole('button', { name: 'Отмена' })).toBeDisabled();
    expect(form.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    expect(sends).toHaveLength(1);
  });

  it('marks the sprint as sent for the home page', async () => {
    const { form, queryClient } = await openForm(...checkInIsAccepted());
    // What the home page has read before the user came here.
    const key = checkInKeys.today(acme.id);
    queryClient.setQueryData(key, {
      sprints: [
        { sprintId: makeSprintOverview().sprint.id, state: 'available' },
        { sprintId: 'other', state: 'available' },
      ],
    });
    await fill(form, FILLED);
    await submit(form);
    await screen.findByRole('region', { name: 'Мой чек-ин' });
    expect(queryClient.getQueryData(key)).toEqual({
      sprints: [
        { sprintId: makeSprintOverview().sprint.id, state: 'sent' },
        { sprintId: 'other', state: 'available' },
      ],
    });
  });

  it('closes the form when the check-in was sent from another tab', async () => {
    const { form } = await openForm(checkInSendFails(409, 'CHECK_IN_ALREADY_SENT'));
    server.use(
      myCheckInIs({ canCheckIn: false, checkIn: makeCheckIn({ doneText: 'Из другой вкладки' }) }),
    );
    await fill(form, FILLED);
    await submit(form);
    expect(await screen.findByText('Чек-ин за сегодня уже отправлен')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const section = await screen.findByRole('region', { name: 'Мой чек-ин' });
    expect(within(section).getByText('Из другой вкладки')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Чек-ин' })).not.toBeInTheDocument();
    const heading = within(section).getByRole('heading', { name: 'Мой чек-ин' });
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it.each([
    ['SPRINT_NOT_ACTIVE', 409],
    ['SPRINT_NOT_FOUND', 404],
  ])('closes the form and shows the completed sprint on %s', async (code, status) => {
    const overview = makeSprintOverview();
    const { form } = await openForm(checkInSendFails(status, code));
    server.use(
      sprintOverviewIs({
        ...overview,
        sprint: { ...overview.sprint, status: 'completed' },
        progress: null,
      }),
    );
    await fill(form, FILLED);
    await submit(form);
    expect(await screen.findByText('Спринт уже завершён')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('Завершён')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Чек-ин' })).not.toBeInTheDocument();
  });

  it('closes the form and drops the button when the day is not a working one', async () => {
    const { form } = await openForm(checkInSendFails(409, 'CHECK_IN_NOT_WORKING_DAY'));
    server.use(myCheckInIs({ canCheckIn: false }));
    await fill(form, FILLED);
    await submit(form);
    expect(await screen.findByText('Сегодня нерабочий день')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Чек-ин' })).not.toBeInTheDocument(),
    );
  });

  it('keeps the form with its answers on any other error', async () => {
    const { form } = await openForm(checkInSendFails(500));
    await fill(form, FILLED);
    await submit(form);
    expect(await form.findByText('Не удалось отправить чек-ин')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Чек-ин' })).toBeInTheDocument();
    expect(doneField(form)).toHaveValue('Сделал форму входа');
    expect(form.getByRole('textbox', { name: 'Что планирую' })).toHaveValue('Описать API');
    expect(form.getByRole('radio', { name: '4 из 5' })).toBeChecked();
    expect(form.getByRole('button', { name: 'Отправить' })).toBeEnabled();
  });

  it('keeps the form and its button when a refetch forbids the check-in', async () => {
    const { form, queryClient } = await openForm();
    await userEvent.type(doneField(form), 'Сделал форму входа');
    const overview = makeSprintOverview();
    server.use(
      myCheckInIs({ canCheckIn: false }),
      sprintOverviewIs({
        ...overview,
        sprint: { ...overview.sprint, status: 'completed' },
        progress: null,
      }),
    );
    await queryClient.invalidateQueries();
    expect(await screen.findByText('Завершён')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Чек-ин' })).toBeInTheDocument();
    expect(doneField(form)).toHaveValue('Сделал форму входа');
    await userEvent.click(form.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Чек-ин' })).not.toBeInTheDocument();
  });
});
