import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  BoardIssue,
  CreateCheckInRequest,
  ProjectAccess,
  SprintOverviewResponse,
  SprintBurndownResponse,
  SprintPulseResponse,
  SprintReport,
} from '@takt/contracts';
import { focusManager, QueryClient } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { onTestFinished } from 'vitest';
import {
  CHECK_IN_DIGEST_PATH,
  CHECK_IN_DRAFT_PATH,
  checkInDigestFails,
  checkInDigestIs,
  checkInDraftFails,
  checkInDraftIs,
  checkInIsAccepted,
  checkInSendFails,
  MY_CHECK_IN_PATH,
  makeCheckIn,
  makeCheckInDigest,
  makeDigestEntry,
  makeDigestUser,
  myCheckInFails,
  myCheckInIs,
} from '@/test/check-ins';
import { createQueryClient } from '@/app/query-client';
import { checkInKeys } from '@/entities/check-in';
import type { IssueCard } from '@/entities/issue';
import { startedSprintsQuery } from '@/entities/sprint';
import { commentsAre } from '@/test/comments';
import { backlogIs, labelsAre, makeBoardIssue, makeIssueDetail } from '@/test/issues';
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
import { makeSprintPulse, SPRINT_PULSE_PATH, sprintPulseFails, sprintPulseIs } from '@/test/pulse';
import { renderWithProviders } from '@/test/render';
import { makeRetro, makeRetroCard, retroFails, retroIs } from '@/test/retro';
import { server } from '@/test/server';
import {
  BURNDOWN_PATH,
  burndownFails,
  burndownIs,
  holdStartedSprints,
  makeBurndown,
  makeBurndownDays,
  makeReportIssue,
  makeScopeChange,
  makeSprintOverview,
  makeSprintReport,
  sprintDefaultsAre,
  sprintHistoryIs,
  sprintIsCompleted,
  sprintOverviewFails,
  sprintOverviewIs,
  startedSprintsAre,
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
    const overview = makeSprintOverview({
      velocity,
      velocitySprints: velocity === null ? 0 : 3,
    });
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
      'Выполнено: Сумма SP в пределах velocity13 SP при velocity 20 SP за 3 спринта',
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
      `${state}: Сумма SP в пределах velocity${points} SP при velocity 20 SP за 3 спринта`,
    );
  });

  it.each([
    [1, '13 SP at velocity 20 SP over 1 sprint'],
    [3, '13 SP at velocity 20 SP over 3 sprints'],
  ])('names %i completed sprints in the velocity item in English', async (count, detail) => {
    signedIn({ ...plannedOverview(), velocitySprints: count });
    server.use(meAs(makeUser({ locale: 'en' })));
    renderWithProviders('/o/acme/p/TKT/sprints/2', { locale: 'en' });
    expect(await screen.findByText(detail)).toBeInTheDocument();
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
      velocitySprints: 3,
      scopeChanges: [makeScopeChange()],
      report: makeSprintReport(),
    });
    return {
      ...overview,
      sprint: { ...overview.sprint, status: 'completed' as const, committedPoints: 8 },
    };
  };

  const retroBlock = () => screen.findByRole('region', { name: 'Ретро' });

  it('offers to start the retro of a completed sprint without cards', async () => {
    signedIn(completedOverview(5));
    open();
    const block = await retroBlock();

    expect(
      await within(block).findByText(
        'Соберите карточки: что было хорошо, что мешало и что попробуем',
      ),
    ).toBeInTheDocument();
    expect(within(block).getByRole('link', { name: 'Начать ретро' })).toHaveAttribute(
      'href',
      '/o/acme/p/TKT/sprints/1/retro',
    );
  });

  it('leads to the retro without the offer when it already has a card', async () => {
    signedIn(completedOverview(5));
    server.use(retroIs(makeRetro({ cards: [makeRetroCard()] })));
    open();
    const block = await retroBlock();

    expect(await within(block).findByRole('link', { name: 'Открыть ретро' })).toHaveAttribute(
      'href',
      '/o/acme/p/TKT/sprints/1/retro',
    );
    expect(screen.queryByRole('link', { name: 'Начать ретро' })).not.toBeInTheDocument();
    expect(within(block).queryByText(/Соберите карточки/)).not.toBeInTheDocument();
  });

  it('gives a Viewer only the link to the retro', async () => {
    signedIn(completedOverview(5), VIEWER);
    server.use(retroIs(makeRetro()));
    const { router } = open();
    const block = await retroBlock();
    const link = await within(block).findByRole('link', { name: 'Открыть ретро' });
    expect(screen.queryByRole('link', { name: 'Начать ретро' })).not.toBeInTheDocument();

    await userEvent.click(link);

    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1/retro');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Ретро: Спринт 1' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Начать ретро' })).not.toBeInTheDocument();
  });

  it('keeps the link to the retro when the number of cards does not load', async () => {
    signedIn(completedOverview(5));
    server.use(retroFails(500));
    open();
    const block = await retroBlock();

    expect(await within(block).findByRole('link', { name: 'Открыть ретро' })).toBeInTheDocument();
    expect(screen.getByText('Коммит: 8 SP · Выполнено: 5 SP')).toBeInTheDocument();
  });

  it('shows a skeleton in place of the link while the retro loads', async () => {
    signedIn(completedOverview(5));
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/sprints/:sprintNumber/retro', () =>
        delay('infinite'),
      ),
    );
    open();
    const block = await retroBlock();

    expect(block.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(within(block).queryByRole('link')).not.toBeInTheDocument();
  });

  it.each(['planned', 'active'] as const)('has no «Ретро» block on a %s sprint', async (status) => {
    const overview = makeSprintOverview();
    signedIn({ ...overview, sprint: { ...overview.sprint, status } });
    open();
    await title();

    expect(screen.queryByRole('region', { name: 'Ретро' })).not.toBeInTheDocument();
  });

  it('shows only the result and the scope log of a completed sprint', async () => {
    signedIn(completedOverview(5));
    open();
    await title();
    expect(screen.getByText('Завершён')).toBeInTheDocument();
    expect(screen.getByText('Коммит: 8 SP · Выполнено: 5 SP')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Ретро' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Отчёт по спринту' })).toBeInTheDocument();
    expect(logItems()).toHaveLength(1);
    expect(screen.queryByText(/Сейчас:/)).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByText(/Осталось|Последний день|Срок вышел/)).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Готовность спринта' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Открыть доску' })).not.toBeInTheDocument();
  });

  it('shows the final Pulse, without the Pulse section, to a user who cannot check in', async () => {
    signedIn({ ...completedOverview(5), finalPulse: { score: 76, zone: 'skip' } }, VIEWER);
    open();
    await title();
    const line = screen.getByText('Пульс: 76 из 100 · Сбивка');
    expect(line.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('region', { name: 'Пульс спринта' })).not.toBeInTheDocument();
  });

  it('says that a completed sprint has no final Pulse', async () => {
    signedIn(completedOverview(5));
    open();
    await title();
    expect(screen.getByText('Пульс: нет данных')).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Отчёт по спринту' })).getByRole('heading', {
        name: 'Вошло в спринт: 15 SP',
      }),
    ).toBeInTheDocument();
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
    expect(within(section).queryByRole('link')).not.toBeInTheDocument();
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

describe('ProjectSprintPage: check-in form', () => {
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
    expect(form.getByRole('combobox', { name: 'Заблокированные задачи' })).toBeInTheDocument();
    expect(form.queryByRole('button', { name: /^Убрать / })).not.toBeInTheDocument();
    expect(scale).toHaveTextContent('😣1😕2😐3🙂4😄5');
  });

  it('chooses a confidence with the arrow keys', async () => {
    const { form } = await openForm();
    const user = userEvent.setup();
    const option = (value: number) => form.getByRole('radio', { name: `${value} из 5` });
    // Tab from the last text field reaches the issue picker and then the scale.
    await user.click(form.getByRole('textbox', { name: 'Блокеры' }));
    await user.tab();
    expect(form.getByRole('combobox', { name: 'Заблокированные задачи' })).toHaveFocus();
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
      linkedIssueIds: [],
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

  it('reads the burndown again after a refusal that leaves the sprint active', async () => {
    const { form, queryClient } = await openForm(checkInSendFails(409, 'CHECK_IN_NOT_WORKING_DAY'));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    const reads = watchBurndownReads();
    server.use(
      myCheckInIs({ canCheckIn: false }),
      burndownIs(makeBurndown({ today: '2027-01-05', days: makeBurndownDays([20, 15]) })),
    );
    await fill(form, FILLED);
    await submit(form);
    expect(
      await screen.findByText('Сегодня осталось 15 SP, по идеальной линии на конец дня 16 SP'),
    ).toBeInTheDocument();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(reads).toHaveLength(1);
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

// The issue picker of the «Блокеры» field.
/** Keeps `POST .../check-ins` pending. */
const checkInNeverAnswers = () =>
  http.post('*/api/organizations/:orgId/projects/:key/sprints/:sprintId/check-ins', async () => {
    await delay('infinite');
    return HttpResponse.json({});
  });

const openPicker = async (form: ReturnType<typeof within>) => {
  await userEvent.click(form.getByRole('combobox', { name: 'Заблокированные задачи' }));
  return screen.findByRole('listbox');
};

/** Answers `GET .../board` with the active sprint of the page holding the given issues. */
const sprintBoardIs = (issues: BoardIssue[], onRead?: () => void) =>
  http.get('*/api/organizations/:orgId/projects/:key/board', () => {
    onRead?.();
    return HttpResponse.json({ sprint: makeSprintOverview().sprint, issues });
  });

const blocker = { reason: 'Нужны ключи', blockingIssue: null };
const tkt1 = makeBoardIssue({ key: 'TKT-1', title: 'Форма входа' });
const tkt2 = makeBoardIssue({
  key: 'TKT-2',
  title: 'Описать API',
  status: 'in_progress',
  blocker,
});
const tkt3 = makeBoardIssue({ key: 'TKT-3', title: 'Макет', status: 'done' });

const optionNames = (list: HTMLElement) =>
  within(list)
    .queryAllByRole('option')
    .map((option) => option.textContent);

describe('ProjectSprintPage: blocked issues of a check-in', () => {
  it('offers the open issues of the sprint and marks the blocked ones', async () => {
    let reads = 0;
    const { form } = await openForm(sprintBoardIs([tkt1, tkt2, tkt3], () => (reads += 1)));
    expect(reads).toBe(0);
    const list = await openPicker(form);
    await within(list).findByRole('option', { name: /TKT-1/ });
    expect(optionNames(list)).toEqual(['TKT-1 Форма входа', 'TKT-2 Описать APIЗаблокировано']);
  });

  const chosen = (form: ReturnType<typeof within>) =>
    form
      .queryAllByRole('button', { name: /^Убрать / })
      .map((button: HTMLElement) => button.getAttribute('aria-label'));

  it('searches by key and title, and lets the user choose and remove issues', async () => {
    const { form } = await openForm(sprintBoardIs([tkt1, tkt2]));
    const list = await openPicker(form);
    const search = screen.getByRole('combobox', { name: 'Найти задачу по ключу или названию' });
    await within(list).findByRole('option', { name: /TKT-1/ });

    await userEvent.type(search, 'форма');
    expect(optionNames(list)).toEqual(['TKT-1 Форма входа']);
    await userEvent.clear(search);
    await userEvent.type(search, 'tkt-2');
    expect(optionNames(list)).toEqual(['TKT-2 Описать APIЗаблокировано']);
    await userEvent.clear(search);

    await userEvent.click(within(list).getByRole('option', { name: /TKT-1/ }));
    await userEvent.click(within(list).getByRole('option', { name: /TKT-2/ }));
    expect(within(list).getByRole('option', { name: /TKT-1/ })).toBeChecked();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(chosen(form)).toEqual(['Убрать TKT-1', 'Убрать TKT-2']);

    await userEvent.click(form.getByRole('button', { name: 'Убрать TKT-1' }));
    expect(chosen(form)).toEqual(['Убрать TKT-2']);
    expect(form.getByText('TKT-2 Описать API')).toBeInTheDocument();
    expect(form.getByRole('combobox', { name: 'Заблокированные задачи' })).toHaveFocus();
  });

  it('lets the user choose and remove an issue with the keyboard', async () => {
    const { form } = await openForm(sprintBoardIs([tkt1, tkt2]));
    const trigger = form.getByRole('combobox', { name: 'Заблокированные задачи' });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const list = await screen.findByRole('listbox');
    await within(list).findByRole('option', { name: /TKT-1/ });
    expect(
      screen.getByRole('combobox', { name: 'Найти задачу по ключу или названию' }),
    ).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}{Enter}{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    // `Esc` closes the list only, not the form.
    expect(screen.getByRole('dialog', { name: 'Чек-ин' })).toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(chosen(form)).toEqual(['Убрать TKT-2']);
    await userEvent.tab();
    expect(form.getByRole('button', { name: 'Убрать TKT-2' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(chosen(form)).toEqual([]);
  });

  it('allows no more than 10 issues', async () => {
    const issues = Array.from({ length: 11 }, (_, index) =>
      makeBoardIssue({ key: `TKT-${index + 1}` }),
    );
    const { form } = await openForm(sprintBoardIs(issues));
    await choose(form, ...issues.slice(0, 10).map((issue) => issue.key));
    const list = await openPicker(form);
    expect(screen.getByText('Не больше 10 задач')).toBeInTheDocument();
    const option = (key: string) =>
      within(list).getByRole('option', { name: new RegExp(`${key} `) });
    expect(option('TKT-11')).toHaveAttribute('aria-disabled', 'true');
    expect(option('TKT-1')).toHaveAttribute('aria-disabled', 'false');
    await userEvent.click(option('TKT-11'));
    await userEvent.click(option('TKT-1'));
    // A free place makes the other issues available again.
    expect(screen.queryByText('Не больше 10 задач')).not.toBeInTheDocument();
    expect(option('TKT-11')).toHaveAttribute('aria-disabled', 'false');
    await userEvent.keyboard('{Escape}');
    expect(chosen(form)).toHaveLength(9);
  });

  it('says that the issues did not load and still sends the check-in', async () => {
    const sent: CreateCheckInRequest[] = [];
    const { form } = await openForm(
      http.get('*/api/organizations/:orgId/projects/:key/board', () =>
        HttpResponse.json({ statusCode: 500, error: 'Error', message: 'Failed' }, { status: 500 }),
      ),
      ...checkInIsAccepted((request) => sent.push(request)),
    );
    await openPicker(form);
    expect(await screen.findByText('Не удалось загрузить задачи')).toBeInTheDocument();
    expect(screen.queryByText('Задачи не найдены')).not.toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await fill(form, { 'Что сделал': 'Сделал форму входа', 'Что планирую': 'Описать API' });
    await submit(form);
    expect(await screen.findByText('Чек-ин отправлен')).toBeInTheDocument();
    expect(sent[0]!.linkedIssueIds).toEqual([]);
  });
});

const CONFIRMATION = { name: 'Заблокировать задачи?' };

/** Opens the list and chooses the issues with the given keys. */
async function choose(form: ReturnType<typeof within>, ...keys: string[]) {
  const list = await openPicker(form);
  for (const key of keys) {
    await userEvent.click(await within(list).findByRole('option', { name: new RegExp(`${key} `) }));
  }
  await userEvent.keyboard('{Escape}');
}

describe('ProjectSprintPage: confirmation of the block', () => {
  const FILLED = { 'Что сделал': 'Сделал форму входа', 'Что планирую': 'Описать API' };
  const REQUIRED = 'Опишите, что мешает';
  const TOO_LONG = 'Не длиннее 500 символов, если выбрана задача';

  async function filledWithIssue(blockers: string, ...handlers: Parameters<typeof server.use>) {
    const sent: CreateCheckInRequest[] = [];
    const view = await openForm(
      ...handlers,
      sprintBoardIs([tkt1, tkt2]),
      ...checkInIsAccepted((request) => sent.push(request)),
    );
    await fill(view.form, FILLED);
    if (blockers) {
      await userEvent.click(view.form.getByRole('textbox', { name: 'Блокеры' }));
      await userEvent.paste(blockers);
    }
    await choose(view.form, 'TKT-1');
    return { ...view, sent };
  }

  it.each([
    ['', REQUIRED],
    ['   ', REQUIRED],
    ['б'.repeat(501), TOO_LONG],
    ['б'.repeat(2001), TOO_LONG],
  ])('rejects the blockers «%.10s» with a chosen issue', async (blockers, message) => {
    const { form, sent } = await filledWithIssue(blockers);
    await submit(form);
    expect(await form.findByText(message)).toBeInTheDocument();
    expect(form.getByRole('textbox', { name: 'Блокеры' })).toBeInvalid();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  const confirmation = () => screen.findByRole('alertdialog', CONFIRMATION);

  it('names the reason and the issues, and sends the check-in after the confirmation', async () => {
    const { form, sent } = await filledWithIssue('Жду доступ к серверу');
    await choose(form, 'TKT-2');
    await submit(form);
    const dialog = await confirmation();
    expect(dialog).toHaveAccessibleDescription('Жду доступ к серверу');
    expect(
      within(dialog)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['TKT-1 Форма входа', 'TKT-2 Описать APIУже заблокирована, причина не изменится']);
    expect(sent).toEqual([]);

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Заблокировать и отправить' }),
    );

    expect(await screen.findByText('Чек-ин отправлен')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(sent).toEqual([
      {
        doneText: 'Сделал форму входа',
        planText: 'Описать API',
        blockersText: 'Жду доступ к серверу',
        confidence: 4,
        linkedIssueIds: [tkt1.id, tkt2.id],
      },
    ]);
  });

  const listedIssues = async () =>
    within(await confirmation())
      .getAllByRole('listitem')
      .map((item) => item.textContent);

  /** Changes the board and waits until the reopened list shows the new options. */
  async function readBoardAgain(
    form: ReturnType<typeof within>,
    issues: BoardIssue[],
    options: string[],
  ) {
    server.use(sprintBoardIs(issues));
    const list = await openPicker(form);
    await waitFor(() => expect(optionNames(list)).toEqual(options));
    await userEvent.keyboard('{Escape}');
  }

  it('marks an issue that was blocked after it was chosen', async () => {
    const { form } = await filledWithIssue('Жду доступ');
    await readBoardAgain(
      form,
      [{ ...tkt1, blocker }, tkt2],
      ['TKT-1 Форма входаЗаблокировано', 'TKT-2 Описать APIЗаблокировано'],
    );
    await submit(form);
    expect(await listedIssues()).toEqual([
      'TKT-1 Форма входаУже заблокирована, причина не изменится',
    ]);
  });

  it('does not mark an issue that was unblocked after it was chosen', async () => {
    const { form } = await filledWithIssue('Жду доступ');
    await choose(form, 'TKT-2');
    await readBoardAgain(
      form,
      [tkt1, { ...tkt2, blocker: null }],
      ['TKT-1 Форма входа', 'TKT-2 Описать API'],
    );
    await submit(form);
    expect(await listedIssues()).toEqual(['TKT-1 Форма входа', 'TKT-2 Описать API']);
  });

  it('keeps the stored mark of an issue that the board no longer holds', async () => {
    const { form } = await filledWithIssue('Жду доступ');
    await choose(form, 'TKT-2');
    await readBoardAgain(form, [tkt1], ['TKT-1 Форма входа']);
    await submit(form);
    expect(await listedIssues()).toEqual([
      'TKT-1 Форма входа',
      'TKT-2 Описать APIУже заблокирована, причина не изменится',
    ]);
  });

  it.each([
    ['«Назад»', () => userEvent.click(screen.getByRole('button', { name: 'Назад' }))],
    ['`Esc`', () => userEvent.keyboard('{Escape}')],
  ])('returns to the form with all answers on %s', async (_, leave) => {
    const { form, sent } = await filledWithIssue('Жду доступ к серверу');
    await submit(form);
    await confirmation();
    await leave();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Чек-ин' })).toBeInTheDocument();
    await waitFor(() => expect(form.getByRole('button', { name: 'Отправить' })).toHaveFocus());
    expect(doneField(form)).toHaveValue('Сделал форму входа');
    expect(form.getByRole('textbox', { name: 'Блокеры' })).toHaveValue('Жду доступ к серверу');
    expect(form.getByRole('radio', { name: '4 из 5' })).toBeChecked();
    expect(form.getByRole('button', { name: 'Убрать TKT-1' })).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it('cannot be closed while the request runs', async () => {
    const { form, dialog: formDialog } = await filledWithIssue('Жду доступ', checkInNeverAnswers());
    await submit(form);
    const dialog = await confirmation();
    const confirm = within(dialog).getByRole('button', { name: 'Заблокировать и отправить' });
    await userEvent.click(confirm);
    await waitFor(() => expect(confirm).toBeDisabled());
    expect(within(dialog).getByRole('button', { name: 'Назад' })).toBeDisabled();
    await userEvent.keyboard('{Escape}{Escape}');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(formDialog).toBeInTheDocument();
  });

  it('sends a check-in without issues at once', async () => {
    const sent: CreateCheckInRequest[] = [];
    const { form } = await openForm(...checkInIsAccepted((request) => sent.push(request)));
    await fill(form, { ...FILLED, Блокеры: 'Жду доступ' });
    await submit(form);
    expect(await screen.findByText('Чек-ин отправлен')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(sent[0]).toMatchObject({ blockersText: 'Жду доступ', linkedIssueIds: [] });
  });

  it('drops the message about the reason once no issue is chosen', async () => {
    const { form } = await filledWithIssue('б'.repeat(501));
    await submit(form);
    await form.findByText(TOO_LONG);
    await userEvent.click(form.getByRole('button', { name: 'Убрать TKT-1' }));
    await waitFor(() => expect(form.queryByText(TOO_LONG)).not.toBeInTheDocument());
  });
});

describe('ProjectSprintPage: issues that can no longer be blocked', () => {
  const REFUSED =
    'Эти задачи больше нельзя заблокировать: TKT-2. Проверьте форму и отправьте её ещё раз';

  async function confirmed(form: ReturnType<typeof within>) {
    await submit(form);
    const dialog = await screen.findByRole('alertdialog', CONFIRMATION);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Заблокировать и отправить' }),
    );
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  }

  async function filledWithTwo(...handlers: Parameters<typeof server.use>) {
    const view = await openForm(...handlers);
    await fill(view.form, {
      'Что сделал': 'Сделал форму входа',
      'Что планирую': 'Описать API',
      Блокеры: 'Жду доступ',
    });
    await choose(view.form, 'TKT-1', 'TKT-2');
    return view;
  }

  it('drops them from the choice, names them and takes the next send', async () => {
    const sent: CreateCheckInRequest[] = [];
    let reads = 0;
    let moved = false;
    const { form } = await filledWithTwo(
      http.get('*/api/organizations/:orgId/projects/:key/board', () => {
        reads += 1;
        return HttpResponse.json({
          sprint: makeSprintOverview().sprint,
          issues: moved ? [tkt1] : [tkt1, tkt2],
        });
      }),
      http.post(
        '*/api/organizations/:orgId/projects/:key/sprints/:sprintId/check-ins',
        () => {
          moved = true;
          return HttpResponse.json(
            {
              statusCode: 409,
              error: 'Conflict',
              message: 'Issues unavailable',
              code: 'CHECK_IN_ISSUES_UNAVAILABLE',
              details: { issueIds: [tkt2.id] },
            },
            { status: 409 },
          );
        },
        { once: true },
      ),
      ...checkInIsAccepted((request) => sent.push(request)),
    );

    await confirmed(form);

    expect(await form.findByText(REFUSED)).toBeInTheDocument();
    expect(screen.queryByText('Не удалось отправить чек-ин')).not.toBeInTheDocument();
    expect(doneField(form)).toHaveValue('Сделал форму входа');
    expect(form.getByRole('textbox', { name: 'Что планирую' })).toHaveValue('Описать API');
    expect(form.getByRole('textbox', { name: 'Блокеры' })).toHaveValue('Жду доступ');
    expect(form.getByRole('radio', { name: '4 из 5' })).toBeChecked();
    expect(form.getByRole('button', { name: 'Убрать TKT-1' })).toBeInTheDocument();
    expect(form.queryByRole('button', { name: 'Убрать TKT-2' })).not.toBeInTheDocument();
    const readsBefore = reads;
    const list = await openPicker(form);
    await waitFor(() => expect(optionNames(list)).toEqual(['TKT-1 Форма входа']));
    expect(reads).toBeGreaterThan(readsBefore);
    await userEvent.keyboard('{Escape}');

    await confirmed(form);

    expect(await screen.findByText('Чек-ин отправлен')).toBeInTheDocument();
    expect(sent.map((request) => request.linkedIssueIds)).toEqual([[tkt1.id]]);
  });

  it('keeps the chosen issue on any other error of the server', async () => {
    const { form } = await filledWithTwo(sprintBoardIs([tkt1, tkt2]), checkInSendFails(500));
    await confirmed(form);
    expect(await form.findByText('Не удалось отправить чек-ин')).toBeInTheDocument();
    expect(doneField(form)).toHaveValue('Сделал форму входа');
    expect(form.getByRole('button', { name: 'Убрать TKT-1' })).toBeInTheDocument();
    expect(form.getByRole('button', { name: 'Убрать TKT-2' })).toBeInTheDocument();

    await userEvent.click(form.getByRole('button', { name: 'Убрать TKT-1' }));
    await userEvent.click(form.getByRole('button', { name: 'Убрать TKT-2' }));
    await submit(form);
    expect(await form.findByText('Не удалось отправить чек-ин')).toBeInTheDocument();
    expect(form.getByRole('textbox', { name: 'Блокеры' })).toHaveValue('Жду доступ');
  });
});

/** Answers the requests of the card `TKT-1` that opens over a page of the project. */
const cardOfTkt1 = (overrides: () => Partial<IssueCard> = () => ({})) => [
  http.get('*/api/organizations/:orgId/projects/:key/issues/TKT-1', () =>
    HttpResponse.json(
      makeIssueDetail({ id: tkt1.id, key: 'TKT-1', title: 'Форма входа', ...overrides() }),
    ),
  ),
  commentsAre([]),
  projectMembersAre([]),
  labelsAre([]),
  backlogIs([]),
];

describe('ProjectSprintPage: linked issues after the check-in', () => {
  it('shows them as links to their cards under the blockers', async () => {
    signedIn();
    server.use(
      myCheckInIs({
        canCheckIn: false,
        checkIn: makeCheckIn({
          linkedIssues: [{ id: tkt1.id, key: 'TKT-1', title: 'Форма входа' }],
        }),
      }),
      ...cardOfTkt1(),
    );
    const { router } = open();
    const section = await screen.findByRole('region', { name: 'Мой чек-ин' });
    await userEvent.click(within(section).getByRole('link', { name: 'TKT-1 Форма входа' }));
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/issues/TKT-1');
    expect(await screen.findByRole('dialog', { name: /TKT-1/ })).toBeInTheDocument();
  });

  it('shows the block on the board and in the card without a reload', async () => {
    let reason: string | null = null;
    const blocker = () => (reason ? { reason, blockingIssue: null } : null);
    signedIn();
    server.use(
      myCheckInIs(),
      http.get('*/api/organizations/:orgId/projects/:key/board', () =>
        HttpResponse.json({
          sprint: makeSprintOverview().sprint,
          issues: [{ ...tkt1, blocker: blocker() }],
        }),
      ),
      ...cardOfTkt1(() => ({ blocker: blocker() })),
      ...checkInIsAccepted((request) => {
        reason = request.blockersText;
      }),
    );
    // The client of the app keeps the card fresh for a while, as the tests' client does not.
    const { router } = renderWithProviders('/o/acme/p/TKT/board', {
      queryClient: createQueryClient(),
    });
    const boardCard = async () =>
      within(await screen.findByRole('region', { name: /^To Do/ })).findByRole('button', {
        name: /Форма входа/,
      });
    await userEvent.click(await boardCard());
    const before = await screen.findByRole('dialog', { name: /TKT-1/ });
    await within(before).findByRole('heading', { level: 2, name: 'Форма входа' });

    await act(() => router.navigate('/o/acme/p/TKT/sprints/1'));
    await userEvent.click(await screen.findByRole('button', { name: 'Чек-ин' }));
    const form = within(await screen.findByRole('dialog', { name: 'Чек-ин' }));
    await form.findByRole('textbox', { name: 'Что сделал' });
    await fill(form, {
      'Что сделал': 'Сделал форму входа',
      'Что планирую': 'Описать API',
      Блокеры: 'Жду доступ к серверу',
    });
    await choose(form, 'TKT-1');
    await submit(form);
    await userEvent.click(await screen.findByRole('button', { name: 'Заблокировать и отправить' }));
    await screen.findByText('Чек-ин отправлен');

    await act(() => router.navigate('/o/acme/p/TKT/board'));
    expect(await boardCard()).toHaveTextContent('Заблокировано');
    await userEvent.click(await boardCard());
    const card = await screen.findByRole('dialog', { name: /TKT-1/ });
    const banner = await within(card).findByRole('region', { name: 'Заблокировано' });
    expect(banner).toHaveTextContent('Жду доступ к серверу');
  });
});

const digest = () => screen.findByRole('region', { name: 'Дайджест команды' });

const missingList = (section: HTMLElement) =>
  within(section).getByRole('list', { name: 'Ещё не прошли' });

describe('ProjectSprintPage: digest of the team', () => {
  it('shows who has checked in today, the average and who has not', async () => {
    signedIn();
    server.use(
      myCheckInIs({ canCheckIn: false, checkIn: makeCheckIn({ confidence: 5 }) }),
      checkInDigestIs({
        checkIns: [
          makeDigestEntry('Борис', { confidence: 4 }),
          makeDigestEntry('Анна', { confidence: 5 }),
        ],
        missing: [makeDigestUser('Вера')],
        averageConfidence: 4.5,
      }),
    );
    open();
    const section = await digest();
    expect(await within(section).findByText('Прошли чек-ин: 2 из 3')).toBeInTheDocument();
    expect(within(section).getByText('Средняя уверенность: 4,5 из 5')).toBeInTheDocument();
    expect(within(section).getByText('Борис')).toBeInTheDocument();
    expect(within(section).getByText('Анна')).toBeInTheDocument();
    expect(within(missingList(section)).getByText('Вера')).toBeInTheDocument();
    expect(within(missingList(section)).queryByText('Борис')).not.toBeInTheDocument();
    const mine = screen.getByRole('region', { name: 'Мой чек-ин' });
    expect(within(mine).getByText('😄 5 из 5')).toBeInTheDocument();
  });

  it('says that nobody has checked in yet and names everyone', async () => {
    signedIn();
    server.use(checkInDigestIs({ missing: ['Анна', 'Борис', 'Вера'].map(makeDigestUser) }));
    open();
    const section = await digest();
    expect(await within(section).findByText('Сегодня чек-инов ещё нет')).toBeInTheDocument();
    expect(within(section).getByText('Прошли чек-ин: 0 из 3')).toBeInTheDocument();
    expect(within(section).getByText('Средняя уверенность: —')).toBeInTheDocument();
    const missing = within(missingList(section)).getAllByRole('listitem');
    expect(missing).toHaveLength(3);
    ['Анна', 'Борис', 'Вера'].forEach((name, index) =>
      expect(missing[index]).toHaveTextContent(name),
    );
  });

  it('has no list of missing people when the whole team has checked in', async () => {
    signedIn();
    server.use(
      checkInDigestIs({
        checkIns: ['Борис', 'Анна', 'Вера'].map((name) => makeDigestEntry(name)),
        averageConfidence: 4,
      }),
    );
    open();
    const section = await digest();
    expect(await within(section).findByText('Прошли чек-ин: 3 из 3')).toBeInTheDocument();
    expect(within(section).getByText('Средняя уверенность: 4,0 из 5')).toBeInTheDocument();
    expect(within(section).queryByText('Ещё не прошли')).not.toBeInTheDocument();
  });

  it('shows only that today is not a working day on a Sunday', async () => {
    signedIn();
    server.use(
      checkInDigestIs({
        date: '2027-01-10',
        isWorkingDay: false,
        trend: [{ date: '2027-01-08', averageConfidence: 4 }],
      }),
    );
    open();
    const section = await digest();
    expect(await within(section).findByText('Сегодня нерабочий день')).toBeInTheDocument();
    expect(within(section).queryByText(/Прошли чек-ин/)).not.toBeInTheDocument();
    expect(within(section).queryByText(/Средняя уверенность/)).not.toBeInTheDocument();
    expect(within(section).queryByText('Сегодня чек-инов ещё нет')).not.toBeInTheDocument();
    expect(within(section).queryByText('Ещё не прошли')).not.toBeInTheDocument();
    const trend = within(section).getByRole('list', { name: 'Уверенность по дням' });
    expect(within(trend).getByRole('listitem')).toHaveTextContent('8 янв.');
    expect(within(trend).getByRole('listitem')).toHaveTextContent('4,0');
  });

  it.each(['planned', 'completed'] as const)(
    'has no digest and does not ask for it on a %s sprint',
    async (status) => {
      const overview = makeSprintOverview();
      signedIn({ ...overview, sprint: { ...overview.sprint, status } });
      const reads: string[] = [];
      const record = ({ request }: { request: Request }) => {
        if (request.url.endsWith('/check-ins')) reads.push(request.url);
      };
      server.events.on('request:start', record);
      onTestFinished(() => server.events.removeListener('request:start', record));
      const view = open();
      await title();
      await waitFor(() => expect(view.queryClient.isFetching()).toBe(0));
      expect(screen.queryByRole('region', { name: 'Дайджест команды' })).not.toBeInTheDocument();
      expect(reads).toEqual([]);
    },
  );

  it('shows a skeleton while the digest loads', async () => {
    signedIn();
    server.use(
      http.get(CHECK_IN_DIGEST_PATH, async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    open();
    const section = await digest();
    expect(section.querySelector('[aria-busy="true"]')).toBeInTheDocument();
  });

  it('says that the digest has not loaded and loads it again on a retry', async () => {
    signedIn();
    server.use(checkInDigestFails(), myCheckInIs());
    open();
    const section = await digest();
    expect(await within(section).findByText('Не удалось загрузить дайджест')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Спринт 1' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Чек-ин' })).toBeInTheDocument();
    server.use(checkInDigestIs({ checkIns: [makeDigestEntry('Борис')], averageConfidence: 4 }));
    await userEvent.click(within(section).getByRole('button', { name: 'Повторить' }));
    expect(await within(section).findByText('Прошли чек-ин: 1 из 1')).toBeInTheDocument();
    expect(within(section).queryByText('Не удалось загрузить дайджест')).not.toBeInTheDocument();
  });

  it('shows the digest to a Viewer', async () => {
    signedIn(makeSprintOverview(), VIEWER);
    server.use(checkInDigestIs({ checkIns: [makeDigestEntry('Борис')], averageConfidence: 4 }));
    open();
    const section = await digest();
    expect(await within(section).findByText('Борис')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Чек-ин' })).not.toBeInTheDocument();
  });
});

describe('ProjectSprintPage: answers in the digest', () => {
  const row = (section: HTMLElement, name: string) =>
    within(section).findByRole('button', { name: new RegExp(name) });

  it('shows collapsed rows and opens the answers of one person', async () => {
    signedIn(makeSprintOverview(), VIEWER);
    server.use(
      checkInDigestIs({
        checkIns: [
          makeDigestEntry('Борис', {
            confidence: 4,
            linkedIssues: [
              { id: '0190d3a0-0000-7000-8000-000000000101', key: 'TKT-1', title: 'Форма входа' },
            ],
          }),
          makeDigestEntry('Анна', { confidence: 5, blockersText: null, planText: 'План Анны' }),
        ],
        averageConfidence: 4.5,
      }),
    );
    open();
    const section = await digest();
    const boris = await row(section, 'Борис');
    const anna = await row(section, 'Анна');
    expect(boris).toHaveAttribute('aria-expanded', 'false');
    expect(anna).toHaveAttribute('aria-expanded', 'false');
    expect(boris).toHaveAccessibleName(/🙂 4 из 5.*Есть блокеры/);
    expect(anna).toHaveAccessibleName(/😄 5 из 5/);
    expect(anna).not.toHaveAccessibleName(/Есть блокеры/);
    expect(within(section).queryByText('Жду доступ к серверу')).not.toBeInTheDocument();
    expect(within(section).queryByText('План Анны')).not.toBeInTheDocument();

    await userEvent.click(boris);

    expect(boris).toHaveAttribute('aria-expanded', 'true');
    expect(within(section).getByText('Сделал форму входа')).toBeInTheDocument();
    expect(within(section).getByText('Описать API')).toBeInTheDocument();
    expect(within(section).getByText('Жду доступ к серверу')).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'TKT-1 Форма входа' })).toHaveAttribute(
      'href',
      '/o/acme/p/TKT/issues/TKT-1',
    );
    expect(anna).toHaveAttribute('aria-expanded', 'false');
    expect(within(section).queryByText('План Анны')).not.toBeInTheDocument();
  });

  it('opens and closes a row with Enter and keeps the focus on it', async () => {
    signedIn();
    server.use(checkInDigestIs({ checkIns: [makeDigestEntry('Борис')], averageConfidence: 4 }));
    open();
    const section = await digest();
    const boris = await row(section, 'Борис');
    boris.focus();
    await userEvent.keyboard('{Enter}');
    expect(within(section).getByText('Описать API')).toBeInTheDocument();
    expect(boris).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(within(section).queryByText('Описать API')).not.toBeInTheDocument();
    expect(boris).toHaveAttribute('aria-expanded', 'false');
    expect(boris).toHaveFocus();
  });

  it('names the author of a deleted account and opens the answers', async () => {
    signedIn();
    const { checkIn } = makeDigestEntry('Борис');
    server.use(checkInDigestIs({ checkIns: [{ author: null, checkIn }], averageConfidence: 4 }));
    open();
    const section = await digest();
    await userEvent.click(await row(section, 'Удалённый пользователь'));
    expect(within(section).getByText('Описать API')).toBeInTheDocument();
  });
});

describe('ProjectSprintPage: trend of the digest', () => {
  const days = (section: HTMLElement) =>
    within(within(section).getByRole('list', { name: 'Уверенность по дням' })).getAllByRole(
      'listitem',
    );

  it('lists the days from the earliest one with the average of each', async () => {
    signedIn();
    server.use(
      checkInDigestIs({
        trend: [
          { date: '2027-01-07', averageConfidence: 4.5 },
          { date: '2027-01-08', averageConfidence: null },
          { date: '2027-01-11', averageConfidence: 3 },
        ],
      }),
    );
    open();
    const section = await digest();
    await within(section).findByRole('list', { name: 'Уверенность по дням' });
    const [first, second, third, ...rest] = days(section);
    expect(rest).toEqual([]);
    expect(first).toHaveTextContent('7 янв.');
    expect(first).toHaveTextContent('4,5');
    expect(second).toHaveTextContent('8 янв.');
    expect(within(second!).getByText('—')).toHaveAttribute('aria-hidden', 'true');
    expect(within(second!).getByText('Нет чек-инов')).toBeInTheDocument();
    expect(third).toHaveTextContent('11 янв.');
    expect(third).toHaveTextContent('3,0');
    // The number is in the text already, so the bars are hidden from assistive technology.
    expect(within(section).queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('says that the trend appears after the first check-in', async () => {
    signedIn();
    open();
    const section = await digest();
    expect(
      await within(section).findByText('Тренд появится после первого чек-ина'),
    ).toBeInTheDocument();
    expect(
      within(section).queryByRole('list', { name: 'Уверенность по дням' }),
    ).not.toBeInTheDocument();
  });
});

describe('ProjectSprintPage: own check-in in the digest', () => {
  it('moves the user to those who have checked in without a reload', async () => {
    const anna = makeDigestEntry('Анна', { confidence: 5 });
    const boris = makeDigestEntry('Борис', { confidence: 4 });
    let current = makeCheckInDigest({
      checkIns: [anna],
      missing: [makeDigestUser('Борис')],
      averageConfidence: 5,
      trend: [{ date: '2027-01-11', averageConfidence: 5 }],
    });
    const { form } = await openForm(
      http.get(CHECK_IN_DIGEST_PATH, () => HttpResponse.json(current)),
      // The server returns a new digest once it has stored the check-in.
      ...checkInIsAccepted(() => {
        current = makeCheckInDigest({
          checkIns: [anna, boris],
          averageConfidence: 4.5,
          trend: [{ date: '2027-01-11', averageConfidence: 4.5 }],
        });
      }),
    );

    await fill(form, { 'Что сделал': 'Сделал форму входа', 'Что планирую': 'Описать API' });
    await submit(form);

    const section = await digest();
    expect(await within(section).findByText('Прошли чек-ин: 2 из 2')).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: /Борис/ })).toBeInTheDocument();
    expect(within(section).getByText('Средняя уверенность: 4,5 из 5')).toBeInTheDocument();
    const trend = within(section).getByRole('list', { name: 'Уверенность по дням' });
    expect(within(trend).getByRole('listitem')).toHaveTextContent('11 янв.4,5');
    expect(within(section).queryByRole('list', { name: 'Ещё не прошли' })).not.toBeInTheDocument();
  });
});

const pulse = () => screen.findByRole('region', { name: 'Пульс спринта' });

describe('ProjectSprintPage: Pulse of the sprint', () => {
  it('shows the score and the zone to a Viewer', async () => {
    signedIn(makeSprintOverview(), VIEWER);
    server.use(sprintPulseIs({ score: 72, zone: 'skip' }));
    open();
    const section = await pulse();
    await waitFor(() => expect(section).toHaveTextContent('72 из 100'));
    expect(within(section).getByText('Сбивка')).toBeInTheDocument();
  });

  it('names each zone and gives it its own icon', async () => {
    const zones = [
      { score: 86, zone: 'steady', name: 'Ровный ритм' },
      { score: 72, zone: 'skip', name: 'Сбивка' },
      { score: 35, zone: 'arrhythmia', name: 'Аритмия' },
    ] as const;
    signedIn();
    const icons: string[] = [];
    for (const { score, zone, name } of zones) {
      server.use(sprintPulseIs({ score, zone }));
      const view = open();
      const section = await pulse();
      const label = await within(section).findByText(name);
      expect(section).toHaveTextContent(`${score} из 100`);
      const icon = label.querySelector('svg');
      expect(icon).toHaveAttribute('aria-hidden', 'true');
      icons.push(icon!.innerHTML);
      view.unmount();
    }
    expect(new Set(icons).size).toBe(3);
  });

  it.each(['planned', 'completed'] as const)(
    'has no section and does not ask for the Pulse on a %s sprint',
    async (status) => {
      const overview = makeSprintOverview();
      signedIn({ ...overview, sprint: { ...overview.sprint, status } });
      const reads: string[] = [];
      const record = ({ request }: { request: Request }) => {
        if (request.url.endsWith('/pulse')) reads.push(request.url);
      };
      server.events.on('request:start', record);
      onTestFinished(() => server.events.removeListener('request:start', record));
      const view = open();
      await title();
      await waitFor(() => expect(view.queryClient.isFetching()).toBe(0));
      expect(screen.queryByRole('region', { name: 'Пульс спринта' })).not.toBeInTheDocument();
      expect(screen.queryByRole('img', { name: /^Кардиограмма/ })).not.toBeInTheDocument();
      expect(reads).toEqual([]);
    },
  );

  it('shows a skeleton while the Pulse loads', async () => {
    signedIn();
    server.use(
      http.get(SPRINT_PULSE_PATH, async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    open();
    const section = await pulse();
    const busy = section.querySelector('[aria-busy="true"]');
    expect(busy).toBeInTheDocument();
    // The chart, the reasons and both buttons keep their place, so that the page does not jump.
    expect(busy!.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(7);
  });

  it('says that the Pulse has not loaded next to the working page and loads it on a retry', async () => {
    signedIn();
    server.use(
      sprintPulseFails(500),
      checkInDigestIs({ checkIns: [makeDigestEntry('Борис')], averageConfidence: 4 }),
    );
    open();
    const section = await pulse();
    expect(await within(section).findByText('Не удалось загрузить пульс')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Спринт 1' })).toBeInTheDocument();
    expect(await within(await digest()).findByText('Борис')).toBeInTheDocument();
    server.use(sprintPulseIs({ score: 72, zone: 'skip' }));
    await userEvent.click(within(section).getByRole('button', { name: 'Повторить' }));
    await waitFor(() => expect(section).toHaveTextContent('72 из 100'));
    expect(within(section).queryByText('Не удалось загрузить пульс')).not.toBeInTheDocument();
  });
});

describe('ProjectSprintPage: Pulse after the own check-in', () => {
  it('keeps the old score while the new one loads, then shows the new score and zone', async () => {
    let current = makeSprintPulse();
    let release: (() => void) | undefined;
    let held: Promise<void> | null = null;
    const sent: CreateCheckInRequest[] = [];
    const { form } = await openForm(
      http.get(SPRINT_PULSE_PATH, async () => {
        await held;
        return HttpResponse.json(current);
      }),
      sprintBoardIs([tkt1]),
      // The server counts the new score once it has stored the check-in.
      ...checkInIsAccepted((request) => {
        sent.push(request);
        current = makeSprintPulse({ score: 67, zone: 'skip' });
        held = new Promise((resolve) => {
          release = resolve;
        });
      }),
    );
    // The open dialog hides the page behind it from role queries.
    const section = await screen.findByRole('region', { name: 'Пульс спринта', hidden: true });
    await waitFor(() => expect(section).toHaveTextContent('100 из 100'));
    expect(within(section).getByText('Ровный ритм')).toBeInTheDocument();

    await userEvent.type(form.getByRole('textbox', { name: 'Что сделал' }), 'Форма входа');
    await userEvent.type(form.getByRole('textbox', { name: 'Что планирую' }), 'Описать API');
    await userEvent.type(form.getByRole('textbox', { name: 'Блокеры' }), 'Жду доступ');
    await userEvent.click(form.getByRole('radio', { name: '1 из 5' }));
    await choose(form, 'TKT-1');
    await submit(form);
    await userEvent.click(await screen.findByRole('button', { name: 'Заблокировать и отправить' }));

    await screen.findByRole('region', { name: 'Мой чек-ин' });
    expect(sent).toMatchObject([{ confidence: 1, linkedIssueIds: [tkt1.id] }]);
    expect(section).toHaveTextContent('100 из 100');
    expect(section.querySelector('[aria-busy="true"]')).not.toBeInTheDocument();

    release!();

    await waitFor(() => expect(section).toHaveTextContent('67 из 100'));
    expect(within(section).getByText('Сбивка')).toBeInTheDocument();
  });

  it('reads the score again when the check-in was sent from another tab', async () => {
    let current = makeSprintPulse();
    const { form } = await openForm(
      http.get(SPRINT_PULSE_PATH, () => HttpResponse.json(current)),
      checkInSendFails(409, 'CHECK_IN_ALREADY_SENT'),
    );
    const section = await screen.findByRole('region', { name: 'Пульс спринта', hidden: true });
    await waitFor(() => expect(section).toHaveTextContent('100 из 100'));
    current = makeSprintPulse({ score: 67, zone: 'skip' });

    await userEvent.type(form.getByRole('textbox', { name: 'Что сделал' }), 'Форма входа');
    await userEvent.type(form.getByRole('textbox', { name: 'Что планирую' }), 'Описать API');
    await userEvent.click(form.getByRole('radio', { name: '1 из 5' }));
    await submit(form);

    await waitFor(() => expect(section).toHaveTextContent('67 из 100'));
  });
});

/** Opens the page with this Pulse and waits for the list of the reasons. */
async function openReasons(pulseResponse: Partial<SprintPulseResponse>, access = LEAD_ACCESS) {
  signedIn(makeSprintOverview(), access);
  server.use(sprintPulseIs(pulseResponse));
  const view = open();
  const section = await pulse();
  const list = await within(section).findByRole('list', { name: 'Причины снижения' });
  return { ...view, section, list };
}

/** The reasons of the list, without the links of the stuck issues nested in one of them. */
const reasonItems = (list: HTMLElement) =>
  within(list)
    .getAllByRole('listitem')
    .filter((item) => item.parentElement === list);

describe('ProjectSprintPage: reasons of the Pulse', () => {
  it('shows the reasons with their hints to a Viewer in the order of the server', async () => {
    const { list } = await openReasons(
      {
        score: 62,
        zone: 'skip',
        reasons: [
          { kind: 'pace', unit: 'points', lag: 0.15, size: 3 },
          { kind: 'confidence', average: 10 / 3 },
          { kind: 'wip', people: 2, limit: 2 },
        ],
      },
      VIEWER,
    );
    const [first, second, third] = reasonItems(list);
    expect(reasonItems(list)).toHaveLength(3);
    expect(first).toHaveTextContent('Темп');
    expect(first).toHaveTextContent('Отставание от графика на 15% (≈3 SP)');
    expect(first).toHaveTextContent(
      'Обсудите на дейли, что можно снять из скоупа, не ломая цель спринта',
    );
    expect(second).toHaveTextContent('Самочувствие');
    expect(second).toHaveTextContent('Уверенность команды упала до 3,3/5');
    expect(second).toHaveTextContent('Спросите на дейли, что беспокоит команду');
    expect(third).toHaveTextContent('Нагрузка');
    expect(third).toHaveTextContent('2 чел. ведут больше 2 задач одновременно');
    expect(third).toHaveTextContent('Закончить важнее, чем начать: сначала доведите текущее');
  });

  it('names issues instead of points in a sprint without estimates', async () => {
    const { list } = await openReasons(
      {
        score: 50,
        zone: 'arrhythmia',
        reasons: [
          { kind: 'pace', unit: 'issues', lag: 0.25, size: 1 },
          {
            kind: 'scope',
            unit: 'issues',
            added: { size: 2, share: 0.5 },
            removed: { size: 0, share: 0 },
          },
        ],
      },
      VIEWER,
    );
    const [first, second] = reasonItems(list);
    expect(first).toHaveTextContent('Отставание от графика на 25% (≈1 задача)');
    expect(second).toHaveTextContent('Стабильность скоупа');
    expect(second).toHaveTextContent('После старта добавлено 2 задачи (50% коммита)');
    expect(second).toHaveTextContent('Новые задачи — в бэклог, если они не нужны для цели спринта');
  });

  it.each([
    [3, 5, 'После старта добавлено 3 SP (15% коммита), убрано 5 SP (25% коммита)'],
    [0, 5, 'После старта убрано 5 SP (25% коммита)'],
    [3, 0, 'После старта добавлено 3 SP (15% коммита)'],
  ])('names %i SP added and %i SP removed, without a zero part', async (added, removed, text) => {
    const { list } = await openReasons({
      score: 85,
      zone: 'steady',
      reasons: [
        {
          kind: 'scope',
          unit: 'points',
          added: { size: added, share: added / 20 },
          removed: { size: removed, share: removed / 20 },
        },
      ],
    });
    const [item] = reasonItems(list);
    expect(within(item!).getByText(text, { exact: true })).toBeInTheDocument();
    expect(item).toHaveTextContent('Новые задачи — в бэклог, если они не нужны для цели спринта');
  });

  it('says how few have checked in and asks to remind the team', async () => {
    const { list } = await openReasons(
      {
        score: 88,
        zone: 'steady',
        reasons: [{ kind: 'participation', authors: 1, participants: 5, days: 2 }],
      },
      VIEWER,
    );
    const [item] = reasonItems(list);
    expect(item).toHaveTextContent('Самочувствие');
    expect(item).toHaveTextContent('Чек-ин за последние 2 рабочих дня прошли 1 из 5');
    expect(item).toHaveTextContent('Напомните команде пройти чек-ин');
    expect(item).not.toHaveTextContent('Спросите на дейли');
  });

  it('counts the stuck issues and takes the quiet days from the server', async () => {
    const { list } = await openReasons(
      {
        score: 70,
        zone: 'skip',
        reasons: [
          {
            kind: 'flow',
            quietDays: 3,
            issues: [{ id: tkt1.id, key: 'TKT-1', title: 'Форма входа', state: 'stale' }],
          },
        ],
      },
      VIEWER,
    );
    const [item] = reasonItems(list);
    expect(item).toHaveTextContent('Блокеры и застой');
    expect(item).toHaveTextContent('1 задача заблокирована или без движения > 3 дн.');
    expect(item).toHaveTextContent('Разберите блокеры первыми; можно попросить помощи у команды');
  });

  it('says that there are no noticeable reasons at 97 points', async () => {
    signedIn();
    server.use(sprintPulseIs({ score: 97 }));
    open();
    const section = await pulse();
    expect(await within(section).findByText('Заметных причин снижения нет')).toBeInTheDocument();
    expect(section).toHaveTextContent('97 из 100');
    expect(
      within(section).queryByRole('list', { name: 'Причины снижения' }),
    ).not.toBeInTheDocument();
  });

  it('leads to the blocked issue through links with the states, only from the flow reason', async () => {
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/issues/TKT-7', () =>
        HttpResponse.json(makeIssueDetail({ key: 'TKT-7', title: 'Описать API' })),
      ),
      commentsAre([]),
      projectMembersAre([]),
      labelsAre([]),
      backlogIs([]),
    );
    const { list, router } = await openReasons({
      score: 55,
      zone: 'arrhythmia',
      reasons: [
        {
          kind: 'flow',
          quietDays: 2,
          issues: [
            { id: tkt2.id, key: 'TKT-7', title: 'Описать API', state: 'blocked' },
            { id: tkt1.id, key: 'TKT-2', title: 'Форма входа', state: 'stale' },
          ],
        },
        { kind: 'pace', unit: 'points', lag: 0.15, size: 3 },
        { kind: 'wip', people: 1, limit: 2 },
      ],
    });
    const [flow, ...others] = reasonItems(list);
    expect(flow).toHaveTextContent('2 задачи заблокированы или без движения > 2 дн.');
    expect(flow).toHaveTextContent('Разберите блокеры первыми; можно попросить помощи у команды');
    const [blocked, stale] = within(flow!).getAllByRole('listitem');
    expect(within(blocked!).getByRole('link')).toHaveAccessibleName('TKT-7 Описать API');
    expect(blocked).toHaveTextContent('Заблокирована');
    expect(within(stale!).getByRole('link')).toHaveAccessibleName('TKT-2 Форма входа');
    expect(stale).toHaveTextContent('Без движения');
    for (const other of others) expect(within(other).queryByRole('link')).not.toBeInTheDocument();

    await userEvent.click(within(flow!).getByRole('link', { name: 'TKT-7 Описать API' }));

    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/issues/TKT-7');
    expect(await screen.findByRole('dialog', { name: /TKT-7/ })).toBeInTheDocument();
  });

  it('opens and closes «Как считается пульс?» with the keyboard', async () => {
    signedIn();
    server.use(sprintPulseIs());
    open();
    const section = await pulse();
    const button = await within(section).findByRole('button', { name: 'Как считается пульс?' });
    for (let step = 0; step < 40 && document.activeElement !== button; step += 1) {
      await userEvent.tab();
    }
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(within(section).queryByRole('table')).not.toBeInTheDocument();

    await userEvent.keyboard('{Enter}');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(within(section).getByRole('table')).toBeInTheDocument();

    await userEvent.keyboard('{Enter}');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(within(section).queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows the value and the weight of the five components', async () => {
    signedIn();
    server.use(
      sprintPulseIs({
        score: 79,
        zone: 'skip',
        components: [
          { kind: 'pace', value: 0.5, weight: 0.35 / 0.85 },
          { kind: 'scope', value: 1, weight: 0.2 / 0.85 },
          { kind: 'flow', value: 1, weight: 0.2 / 0.85 },
          { kind: 'wip', value: 1, weight: 0.1 / 0.85 },
          { kind: 'confidence', value: null, weight: null },
        ],
      }),
    );
    open();
    const section = await pulse();
    await userEvent.click(
      await within(section).findByRole('button', { name: 'Как считается пульс?' }),
    );
    expect(section).toHaveTextContent('Индекс равен среднему значению компонентов с учётом веса.');
    expect(section).toHaveTextContent(
      'Компоненты без данных не учитываются, а их вес делят остальные.',
    );
    const table = within(section).getByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual(['Компонент', 'Значение', 'Вес']);
    const rows = within(table).getAllByRole('row').slice(1);
    const cells = rows.map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    );
    expect(cells).toEqual([
      ['50%', '41%'],
      ['100%', '24%'],
      ['100%', '24%'],
      ['100%', '12%'],
      ['нет данных', '—'],
    ]);
    const names = [
      ['Темп', 'Отставание от идеального графика; в начале спринта весит меньше'],
      ['Стабильность скоупа', 'Изменения скоупа после старта'],
      ['Блокеры и застой', 'Доля застрявших задач в работе'],
      ['Нагрузка', 'Перегрузка участников'],
      ['Самочувствие', 'Уверенность команды из чек-инов'],
    ];
    names.forEach(([name, meaning], index) => {
      const header = within(rows[index]!).getByRole('rowheader');
      expect(header).toHaveTextContent(name!);
      expect(header).toHaveTextContent(meaning!);
    });
    // The dash says nothing to a screen reader, the «нет данных» next to it does.
    expect(within(rows[4]!).getByText('—')).toHaveAttribute('aria-hidden', 'true');
  });

  it('adds the reasons after the own check-in and keeps the breakdown open', async () => {
    // The only issue in progress, not blocked yet.
    const issue = { ...tkt2, blocker: null };
    let current = makeSprintPulse();
    signedIn();
    server.use(
      myCheckInIs(),
      http.get(SPRINT_PULSE_PATH, () => HttpResponse.json(current)),
      sprintBoardIs([issue]),
      ...checkInIsAccepted(() => {
        current = makeSprintPulse({
          score: 67,
          zone: 'skip',
          components: [
            { kind: 'pace', value: 1, weight: 0.35 },
            { kind: 'scope', value: 1, weight: 0.2 },
            { kind: 'flow', value: 0, weight: 0.2 },
            { kind: 'wip', value: 1, weight: 0.1 },
            { kind: 'confidence', value: 0.15, weight: 0.15 },
          ],
          reasons: [
            {
              kind: 'flow',
              quietDays: 2,
              issues: [{ id: issue.id, key: 'TKT-2', title: 'Описать API', state: 'blocked' }],
            },
            { kind: 'confidence', average: 1 },
          ],
        });
      }),
    );
    open();
    const section = await pulse();
    expect(await within(section).findByText('Заметных причин снижения нет')).toBeInTheDocument();
    await userEvent.click(within(section).getByRole('button', { name: 'Как считается пульс?' }));
    const confidence = () => within(section).getByRole('row', { name: /^Самочувствие/ });
    expect(confidence()).toHaveTextContent('нет данных');

    await userEvent.click(await screen.findByRole('button', { name: 'Чек-ин' }));
    const form = within(await screen.findByRole('dialog', { name: 'Чек-ин' }));
    await form.findByRole('textbox', { name: 'Что сделал' });
    await userEvent.type(form.getByRole('textbox', { name: 'Что сделал' }), 'Форма входа');
    await userEvent.type(form.getByRole('textbox', { name: 'Что планирую' }), 'Описать API');
    await userEvent.type(form.getByRole('textbox', { name: 'Блокеры' }), 'Жду доступ');
    await userEvent.click(form.getByRole('radio', { name: '1 из 5' }));
    await choose(form, 'TKT-2');
    await submit(form);
    await userEvent.click(await screen.findByRole('button', { name: 'Заблокировать и отправить' }));

    const list = await within(section).findByRole('list', { name: 'Причины снижения' });
    const [flow, mood] = reasonItems(list);
    expect(reasonItems(list)).toHaveLength(2);
    expect(flow).toHaveTextContent('Блокеры и застой');
    expect(within(flow!).getByRole('link', { name: 'TKT-2 Описать API' })).toBeInTheDocument();
    expect(mood).toHaveTextContent('Самочувствие');
    expect(within(section).getByRole('button', { name: 'Как считается пульс?' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(confidence()).toHaveTextContent('15%');
    expect(within(confidence()).getAllByRole('cell')[1]).toHaveTextContent('15%');
  });
});

/** The working days of the sprint from 4 to 15 January. Today is 11 January, 7 January is a gap. */
const WEEK_AND_A_HALF: SprintPulseResponse['cardiogram'] = {
  today: '2027-01-11',
  days: [
    { date: '2027-01-04', score: 100, zone: 'steady' },
    { date: '2027-01-05', score: 92, zone: 'steady' },
    { date: '2027-01-06', score: 84, zone: 'steady' },
    { date: '2027-01-07', score: null, zone: null },
    { date: '2027-01-08', score: 72, zone: 'skip' },
    { date: '2027-01-11', score: 79, zone: 'skip' },
    { date: '2027-01-12', score: null, zone: null },
    { date: '2027-01-13', score: null, zone: null },
    { date: '2027-01-14', score: null, zone: null },
    { date: '2027-01-15', score: null, zone: null },
  ],
};

/** Opens the page of an active sprint with this cardiogram and waits for its chart. */
async function openCardiogram(cardiogram = WEEK_AND_A_HALF, access = LEAD_ACCESS) {
  signedIn(makeSprintOverview(), access);
  server.use(sprintPulseIs({ score: 79, zone: 'skip', cardiogram }));
  open();
  const section = await pulse();
  const chart = await within(section).findByRole('img', { name: /^Кардиограмма/ });
  const points = [...chart.querySelectorAll('[data-slot="cardiogram-point"]')].map((point) => ({
    x: Number(point.getAttribute('x1')),
    y: Number(point.getAttribute('y1')),
  }));
  const lines = [...chart.querySelectorAll('[data-slot="cardiogram-line"]')].map((line) =>
    line.getAttribute('points')!.split(' '),
  );
  const [, , width] = chart.querySelector('svg')!.getAttribute('viewBox')!.split(' ').map(Number);
  return { section, chart, points, lines, width: width! };
}

describe('ProjectSprintPage: cardiogram of the Pulse', () => {
  it('draws a point per day with a score and breaks the line on the day without one', async () => {
    const { points, lines, width } = await openCardiogram();
    expect(points).toHaveLength(5);
    // The higher the score, the higher the point: 100, 92, 84, 72, 79.
    const [first, second, third, fourth, fifth] = points.map((point) => point.y);
    expect(first).toBeLessThan(second!);
    expect(second).toBeLessThan(third!);
    expect(third).toBeLessThan(fifth!);
    expect(fifth).toBeLessThan(fourth!);
    const at = ({ x, y }: { x: number; y: number }) => `${x},${y}`;
    expect(lines).toEqual([points.slice(0, 3).map(at), points.slice(3).map(at)]);
    // Ten days share the width, and the four future days after the last point stay empty.
    expect(width).toBe(10);
    expect(points[4]!.x).toBeLessThan(6);
  });

  it('draws one point and no line on the first day of the sprint', async () => {
    const { points, lines } = await openCardiogram({
      today: '2027-01-04',
      days: [
        { date: '2027-01-04', score: 79, zone: 'skip' },
        { date: '2027-01-05', score: null, zone: null },
      ],
    });
    expect(points).toHaveLength(1);
    expect(lines).toEqual([]);
  });

  it('shows the chart to a Viewer as an image with the score of today', async () => {
    const { section, chart } = await openCardiogram(WEEK_AND_A_HALF, VIEWER);
    expect(chart).toHaveAccessibleName('Кардиограмма: индекс по дням спринта, сегодня 79 из 100');
    expect(chart.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    // The labels of the scale and the first and the last days.
    expect(chart).toHaveTextContent('1000');
    expect(chart).toHaveTextContent('4 янв.15 янв.');
    expect(within(section).getAllByRole('img')).toHaveLength(1);
  });
});

const showDays = (section: HTMLElement) =>
  within(section).getByRole('button', { name: 'Показать по дням' });

const daysTable = (section: HTMLElement) =>
  within(section).getByRole('table', { name: 'Индекс по дням' });

/** The text of the cells of each day of the table, without the header row. */
const dayRows = (section: HTMLElement) =>
  within(daysTable(section))
    .getAllByRole('row')
    .slice(1)
    .map((row) => [
      within(row).getByRole('rowheader').textContent,
      ...within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ]);

describe('ProjectSprintPage: score by day', () => {
  it('lists the days up to today with their score and zone', async () => {
    const { section } = await openCardiogram();
    expect(within(section).queryByRole('table')).not.toBeInTheDocument();
    await userEvent.click(showDays(section));
    expect(dayRows(section)).toEqual([
      ['4 янв.', '100', 'Ровный ритм'],
      ['5 янв.', '92', 'Ровный ритм'],
      ['6 янв.', '84', 'Ровный ритм'],
      ['7 янв.', 'нет данных', '—'],
      ['8 янв.', '72', 'Сбивка'],
      ['11 янв.сегодня', '79', 'Сбивка'],
    ]);
    const zone = within(daysTable(section)).getAllByText('Сбивка')[0]!;
    expect(zone.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    // The dash says nothing to a screen reader, the «нет данных» next to it does.
    expect(within(daysTable(section)).getByText('—')).toHaveAttribute('aria-hidden', 'true');
  });

  it('opens and closes the table with the keyboard', async () => {
    const { section } = await openCardiogram();
    const button = showDays(section);
    for (let step = 0; step < 40 && document.activeElement !== button; step += 1) {
      await userEvent.tab();
    }
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('aria-expanded', 'false');

    await userEvent.keyboard('{Enter}');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(daysTable(section)).toBeInTheDocument();

    await userEvent.keyboard('{Enter}');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(within(section).queryByRole('table')).not.toBeInTheDocument();
  });
});

describe('ProjectSprintPage: cardiogram after the own check-in', () => {
  it('moves the point of today and keeps the table open', async () => {
    let current = makeSprintPulse();
    signedIn();
    server.use(
      http.get(SPRINT_PULSE_PATH, () => HttpResponse.json(current)),
      sprintBoardIs([tkt1]),
      // The server counts the new score once it has stored the check-in.
      ...checkInIsAccepted(() => {
        current = makeSprintPulse({ score: 67, zone: 'skip' });
      }),
      // After the handlers of the send: the first match wins, and those know that it is sent.
      myCheckInIs(),
    );
    open();
    const section = await pulse();
    const chart = await within(section).findByRole('img', { name: /^Кардиограмма/ });
    await userEvent.click(showDays(section));
    expect(dayRows(section)).toEqual([['11 янв.сегодня', '100', 'Ровный ритм']]);

    await userEvent.click(await screen.findByRole('button', { name: 'Чек-ин' }));
    const form = within(await screen.findByRole('dialog', { name: 'Чек-ин' }));
    await userEvent.type(await form.findByRole('textbox', { name: 'Что сделал' }), 'Форма входа');
    await userEvent.type(form.getByRole('textbox', { name: 'Что планирую' }), 'Описать API');
    await userEvent.click(form.getByRole('radio', { name: '1 из 5' }));
    await submit(form);
    await screen.findByRole('region', { name: 'Мой чек-ин' });

    await waitFor(() => expect(dayRows(section)).toEqual([['11 янв.сегодня', '67', 'Сбивка']]));
    expect(showDays(section)).toHaveAttribute('aria-expanded', 'true');
    expect(chart).toHaveAccessibleName('Кардиограмма: индекс по дням спринта, сегодня 67 из 100');
  });
});

const heartOf = (section: HTMLElement) => section.querySelector('[data-slot="pulse-heart"]');

describe('ProjectSprintPage: the Pulse widget', () => {
  it('shows the score once, with a heart next to it and one chart', async () => {
    signedIn();
    server.use(sprintPulseIs({ score: 79, zone: 'skip', cardiogram: WEEK_AND_A_HALF }));
    open();
    const section = await pulse();
    await within(section).findByRole('img', { name: /^Кардиограмма/ });

    expect(document.body.textContent!.match(/79\s*из 100/g)).toHaveLength(1);
    expect(screen.getAllByRole('img', { name: /^Кардиограмма/ })).toHaveLength(1);
    const hearts = document.querySelectorAll('[data-slot="pulse-heart"]');
    expect(hearts).toHaveLength(1);
    expect(hearts[0]).toHaveAttribute('aria-hidden', 'true');
  });
});

const beatOf = (section: HTMLElement) => heartOf(section) as HTMLElement;
const sweepOf = (section: HTMLElement) =>
  section.querySelector<HTMLElement>('[data-slot="cardiogram-sweep"]');

/** The whole time of the motion of an element in seconds. */
const motionSeconds = (element: HTMLElement) =>
  Number.parseFloat(element.style.animationDuration) *
  Number(element.style.animationIterationCount);

describe('ProjectSprintPage: motion of the Pulse widget', () => {
  it.each([
    ['steady', 86],
    ['skip', 72],
    ['arrhythmia', 35],
  ] as const)('stops the heart and the line in 5 seconds in the %s zone', async (zone, score) => {
    const { days } = WEEK_AND_A_HALF;
    const cardiogram = {
      today: '2027-01-11',
      days: days.map((day) => (day.date === '2027-01-11' ? { ...day, score, zone } : day)),
    };
    signedIn();
    server.use(sprintPulseIs({ score, zone, cardiogram }));
    open();
    const section = await pulse();
    await within(section).findByRole('img', { name: /^Кардиограмма/ });

    for (const element of [beatOf(section), sweepOf(section)!]) {
      expect(motionSeconds(element)).toBeGreaterThan(0);
      expect(motionSeconds(element)).toBeLessThanOrEqual(5);
    }
  });
});

describe('ProjectSprintPage: motion of the Pulse widget after a change', () => {
  /** The Pulse of the second day of the chart, so that the chart has a line. */
  const withLine = (score: number) =>
    makeSprintPulse({
      score,
      zone: 'skip',
      cardiogram: {
        today: '2027-01-11',
        days: [
          { date: '2027-01-08', score: 84, zone: 'steady' },
          { date: '2027-01-11', score, zone: 'skip' },
        ],
      },
    });

  it('starts again when the score goes from 79 to 72 after a check-in', async () => {
    let current = withLine(79);
    const { form } = await openForm(
      http.get(SPRINT_PULSE_PATH, () => HttpResponse.json(current)),
      // The server counts the new score once it has stored the check-in.
      ...checkInIsAccepted(() => {
        current = withLine(72);
      }),
    );
    const section = await screen.findByRole('region', { name: 'Пульс спринта', hidden: true });
    await waitFor(() => expect(section).toHaveTextContent('79 из 100'));
    const heart = heartOf(section);
    const sweep = sweepOf(section);
    expect(sweep).toBeInTheDocument();

    await userEvent.type(form.getByRole('textbox', { name: 'Что сделал' }), 'Форма входа');
    await userEvent.type(form.getByRole('textbox', { name: 'Что планирую' }), 'Описать API');
    await userEvent.click(form.getByRole('radio', { name: '1 из 5' }));
    await submit(form);

    await waitFor(() => expect(section).toHaveTextContent('72 из 100'));
    expect(heartOf(section)).not.toBe(heart);
    expect(sweepOf(section)).not.toBe(sweep);
  });

  it('keeps the elements after a background refetch with the same score', async () => {
    let reads = 0;
    signedIn();
    server.use(
      http.get(SPRINT_PULSE_PATH, () => {
        reads += 1;
        return HttpResponse.json(withLine(79));
      }),
    );
    const { queryClient } = open();
    const section = await pulse();
    await within(section).findByRole('img', { name: /^Кардиограмма/ });
    const heart = heartOf(section);
    const sweep = sweepOf(section);

    await act(() => queryClient.invalidateQueries());

    expect(reads).toBe(2);
    expect(heartOf(section)).toBe(heart);
    expect(sweepOf(section)).toBe(sweep);
  });

  it('moves only the heart on the first day, when the chart has no line', async () => {
    await openCardiogram({
      today: '2027-01-04',
      days: [
        { date: '2027-01-04', score: 79, zone: 'skip' },
        { date: '2027-01-05', score: null, zone: null },
      ],
    });
    const section = await pulse();
    expect(heartOf(section)).toBeInTheDocument();
    expect(sweepOf(section)).not.toBeInTheDocument();
  });
});

describe('ProjectSprintPage: live Pulse', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  const nextPoll = () => act(() => vi.advanceTimersByTimeAsync(20_000));

  const blocked = makeSprintPulse({
    score: 76,
    zone: 'skip',
    reasons: [
      {
        kind: 'flow',
        quietDays: 2,
        issues: [
          {
            id: '6d2e3f63-7b1b-4b4c-8e72-000000000902',
            key: 'TKT-2',
            title: 'Описать API',
            state: 'blocked',
          },
        ],
      },
    ],
  });

  it('shows 76 with the blocked issue after a block by another person', async () => {
    let current = makeSprintPulse();
    signedIn();
    server.use(http.get(SPRINT_PULSE_PATH, () => HttpResponse.json(current)));
    open();
    const section = await pulse();
    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(await within(section).findByRole('button', { name: 'Как считается пульс?' }));
    expect(section).toHaveTextContent('100 из 100');
    current = blocked;

    await nextPoll();

    await waitFor(() => expect(section).toHaveTextContent('76 из 100'));
    expect(section).toHaveTextContent('Сбивка');
    expect(section).toHaveTextContent('Блокеры и застой');
    expect(within(section).getByRole('link', { name: 'TKT-2 Описать API' })).toBeInTheDocument();
    // The breakdown stays open over the new data.
    expect(within(section).getByRole('table')).toBeInTheDocument();
  });

  it('keeps 100 after a failed refetch and shows 76 after the next one', async () => {
    let answer = () => HttpResponse.json(makeSprintPulse());
    let reads = 0;
    signedIn();
    server.use(
      http.get(SPRINT_PULSE_PATH, () => {
        reads += 1;
        return answer();
      }),
    );
    open();
    const section = await pulse();
    await waitFor(() => expect(section).toHaveTextContent('100 из 100'));
    answer = () =>
      HttpResponse.json(
        { statusCode: 500, error: 'Error', message: 'Failed' },
        { status: 500 },
      ) as never;

    await nextPoll();
    await waitFor(() => expect(reads).toBe(2));
    // Time for the answer to reach the screen.
    await act(() => vi.advanceTimersByTimeAsync(1_000));

    expect(section).toHaveTextContent('100 из 100');
    expect(section).not.toHaveTextContent('Не удалось загрузить пульс');

    answer = () => HttpResponse.json(blocked);
    await nextPoll();

    await waitFor(() => expect(section).toHaveTextContent('76 из 100'));
  });

  it('does not ask while the tab is hidden and asks on the return', async () => {
    let reads = 0;
    signedIn();
    server.use(
      http.get(SPRINT_PULSE_PATH, () => {
        reads += 1;
        return HttpResponse.json(reads === 1 ? makeSprintPulse() : blocked);
      }),
    );
    open();
    const section = await pulse();
    await waitFor(() => expect(section).toHaveTextContent('100 из 100'));
    onTestFinished(() => focusManager.setFocused(undefined));
    act(() => focusManager.setFocused(false));

    await nextPoll();
    await nextPoll();
    expect(reads).toBe(1);

    act(() => focusManager.setFocused(true));
    await waitFor(() => expect(section).toHaveTextContent('76 из 100'));
  });

  it('keeps 76 and stops asking after the sprint was completed elsewhere', async () => {
    let completed = false;
    let reads = 0;
    signedIn();
    server.use(
      http.get(SPRINT_PULSE_PATH, () => {
        reads += 1;
        return completed
          ? HttpResponse.json(
              { statusCode: 409, error: 'Conflict', message: 'Done', code: 'SPRINT_NOT_ACTIVE' },
              { status: 409 },
            )
          : HttpResponse.json(blocked);
      }),
    );
    open();
    const section = await pulse();
    await waitFor(() => expect(section).toHaveTextContent('76 из 100'));
    completed = true;

    await nextPoll();
    await waitFor(() => expect(reads).toBe(2));
    await nextPoll();
    await nextPoll();

    expect(reads).toBe(2);
    expect(section).toHaveTextContent('76 из 100');
  });

  it('keeps the error and its focused button while a poll after a failed first load runs', async () => {
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let reads = 0;
    signedIn();
    server.use(
      http.get(SPRINT_PULSE_PATH, async () => {
        reads += 1;
        if (reads === 1) {
          return HttpResponse.json(
            { statusCode: 500, error: 'Error', message: 'Failed' },
            { status: 500 },
          );
        }
        await released;
        return HttpResponse.json(makeSprintPulse({ score: 76, zone: 'skip' }));
      }),
    );
    open();
    const section = await pulse();
    const retry = await within(section).findByRole('button', { name: 'Повторить' });
    retry.focus();

    await nextPoll();
    await waitFor(() => expect(reads).toBe(2));

    expect(screen.getByText('Не удалось загрузить пульс')).toBeInTheDocument();
    expect(retry).toBeInTheDocument();
    expect(retry).toHaveFocus();

    release();
    await waitFor(() => expect(section).toHaveTextContent('76 из 100'));
    expect(screen.queryByText('Не удалось загрузить пульс')).not.toBeInTheDocument();
  });
});

/** The page of a completed «Спринт 1» with the given report. */
const completedWithReport = (
  report = makeSprintReport(),
  extra: Partial<SprintOverviewResponse> = {},
) => {
  const overview = makeSprintOverview({ progress: null, completedPoints: 5, report, ...extra });
  return {
    ...overview,
    sprint: { ...overview.sprint, status: 'completed' as const, committedPoints: 10 },
  };
};

const reportSection = () => screen.getByRole('region', { name: 'Отчёт по спринту' });

/** The report of «тихий спринт»: no changes of the scope and no changes of estimates. */
const quietReport = (tkt2Points = 3, points: Partial<SprintReport['points']> = {}) =>
  makeSprintReport({
    points: {
      committed: 10,
      added: 0,
      estimateChange: 0,
      completed: 5,
      carriedOver: 5,
      removed: 0,
      ...points,
    },
    issues: [
      makeReportIssue('TKT-1'),
      makeReportIssue('TKT-2', {
        outcome: 'carried_over',
        firstPoints: 3,
        lastPoints: tkt2Points as 2 | 3,
      }),
      makeReportIssue('TKT-3', { outcome: 'carried_over', firstPoints: 2, lastPoints: 2 }),
    ],
  });

/** Tells whether the second element comes after the first one in the document. */
const follows = (first: HTMLElement, second: HTMLElement) =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('ProjectSprintPage: report of the completed sprint', () => {
  it('shows the same sum for what went into the sprint and for how it ended', async () => {
    signedIn(completedWithReport());
    open();
    await title();
    const report = within(reportSection());
    expect(report.getByRole('heading', { name: 'Вошло в спринт: 15 SP' })).toBeInTheDocument();
    expect(report.getByRole('heading', { name: 'Чем закончилось: 15 SP' })).toBeInTheDocument();
    expect(
      report.getByText(
        'Коммит и добавленное посчитаны по оценке на момент попадания в спринт, а итог по последней оценке до завершения',
      ),
    ).toBeInTheDocument();
  });

  it('counts the issues and the points of each number', async () => {
    signedIn(completedWithReport());
    open();
    await title();
    const report = within(reportSection());
    for (const row of [
      'Коммит: 3 задачи · 10 SP',
      'Добавлено после старта: 1 задача · 3 SP',
      'Изменение оценок: 1 задача · +2 SP',
      'Выполнено: 1 задача · 5 SP',
      'Перенесено: 2 задачи · 8 SP',
      'Убрано: 1 задача · 2 SP',
    ]) {
      expect(report.getByText(row)).toBeInTheDocument();
    }
  });

  it('shows the commitment as both sums of a sprint without changes of the scope', async () => {
    signedIn(completedWithReport(quietReport()));
    open();
    await title();
    const report = within(reportSection());
    expect(report.getByRole('heading', { name: 'Вошло в спринт: 10 SP' })).toBeInTheDocument();
    expect(report.getByRole('heading', { name: 'Чем закончилось: 10 SP' })).toBeInTheDocument();
    expect(report.getByText('Изменение оценок: 0 задач · 0 SP')).toBeInTheDocument();
  });

  it('writes a lower sum of estimates with the minus sign', async () => {
    signedIn(completedWithReport(quietReport(2, { estimateChange: -1, carriedOver: 4 })));
    open();
    await title();
    expect(
      within(reportSection()).getByText('Изменение оценок: 1 задача · \u22121 SP'),
    ).toBeInTheDocument();
  });

  it('counts the issues of a team that does not estimate', async () => {
    const unestimated = { firstPoints: null, lastPoints: null };
    signedIn(
      completedWithReport(
        makeSprintReport({
          points: {
            committed: 0,
            added: 0,
            estimateChange: 0,
            completed: 0,
            carriedOver: 0,
            removed: 0,
          },
          issues: [
            makeReportIssue('TKT-1', unestimated),
            makeReportIssue('TKT-2', { outcome: 'carried_over', ...unestimated }),
          ],
        }),
      ),
    );
    open();
    await title();
    const report = within(reportSection());
    expect(report.getByText('Коммит: 2 задачи · 0 SP')).toBeInTheDocument();
    expect(report.getByText('Выполнено: 1 задача · 0 SP')).toBeInTheDocument();
    expect(report.getByText('Перенесено: 1 задача · 0 SP')).toBeInTheDocument();
  });

  it('puts the report between the final Pulse and the scope log', async () => {
    signedIn(completedWithReport(makeSprintReport(), { scopeChanges: [makeScopeChange()] }));
    open();
    await title();
    expect(follows(screen.getByText('Пульс: нет данных'), reportSection())).toBe(true);
    expect(follows(reportSection(), screen.getByRole('region', { name: 'Изменения скоупа' }))).toBe(
      true,
    );
  });

  it.each(['active', 'planned'] as const)(
    'has no report while the sprint is %s',
    async (status) => {
      const overview = makeSprintOverview();
      signedIn({
        ...overview,
        sprint: { ...overview.sprint, status },
        progress: status === 'active' ? overview.progress : null,
      });
      open();
      await title();
      expect(screen.queryByRole('region', { name: 'Отчёт по спринту' })).not.toBeInTheDocument();
    },
  );
});

const rowButton = (name: string) =>
  within(reportSection()).getByRole('button', { name: new RegExp(`^${name}:`) });

const rowList = (name: string) =>
  within(reportSection()).getByRole('list', { name: new RegExp(`^${name}:`) });

const rowItems = (name: string) => within(rowList(name)).getAllByRole('listitem');

/** Renders the page of a completed sprint and waits for its report. */
async function openReport(report = makeSprintReport()) {
  signedIn(completedWithReport(report));
  const view = open();
  await title();
  return view;
}

describe('ProjectSprintPage: issues behind the numbers of the report', () => {
  it('opens the carried over issues with the estimates they were counted by', async () => {
    await openReport();
    const row = rowButton('Перенесено');
    expect(row).toHaveAttribute('aria-expanded', 'false');
    expect(rowList('Перенесено').closest('[inert]')).not.toBeNull();

    await userEvent.click(row);

    expect(row).toHaveAttribute('aria-expanded', 'true');
    expect(row).toHaveAttribute('aria-controls', rowList('Перенесено').closest('[id]')!.id);
    expect(rowList('Перенесено').closest('[inert]')).toBeNull();
    const [second, fourth] = rowItems('Перенесено');
    expect(rowItems('Перенесено')).toHaveLength(2);
    expect(second).toHaveTextContent('TKT-2');
    expect(second).toHaveTextContent('Задача TKT-2');
    expect(within(second!).getByText('5 SP')).toBeInTheDocument();
    expect(fourth).toHaveTextContent('TKT-4');
    expect(within(fourth!).getByText('3 SP')).toBeInTheDocument();
    expect(within(second!).getByRole('link', { name: 'TKT-2' })).toHaveAttribute(
      'href',
      '/o/acme/p/TKT/issues/TKT-2',
    );
  });

  it('does not open a number without issues and leaves it out of the Tab order', async () => {
    await openReport(
      makeSprintReport({
        points: {
          committed: 5,
          added: 0,
          estimateChange: 0,
          completed: 5,
          carriedOver: 0,
          removed: 0,
        },
        issues: [makeReportIssue('TKT-1')],
      }),
    );
    const report = within(reportSection());
    expect(report.getByText('Убрано: 0 задач · 0 SP')).toBeInTheDocument();
    expect(report.queryByRole('button', { name: /^Убрано:/ })).not.toBeInTheDocument();
    expect(report.getAllByRole('button')).toHaveLength(2);
  });

  it('opens a list and then the card of an issue with the keyboard', async () => {
    const { router } = await openReport();
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/issues/TKT-3', () =>
        HttpResponse.json(makeIssueDetail({ key: 'TKT-3', title: 'Задача TKT-3' })),
      ),
      commentsAre([]),
      projectMembersAre([]),
      labelsAre([]),
      backlogIs([]),
    );
    const row = rowButton('Убрано');

    row.focus();
    await userEvent.keyboard('{Enter}');
    expect(row).toHaveAttribute('aria-expanded', 'true');
    await userEvent.tab();
    expect(within(rowList('Убрано')).getByRole('link', { name: 'TKT-3' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');

    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/issues/TKT-3');
    expect(await screen.findByRole('dialog', { name: /TKT-3/ })).toBeInTheDocument();
  });

  it('keeps an open list when another one opens', async () => {
    await openReport();
    await userEvent.click(rowButton('Коммит'));
    await userEvent.click(rowButton('Перенесено'));
    expect(rowButton('Коммит')).toHaveAttribute('aria-expanded', 'true');
    expect(rowButton('Перенесено')).toHaveAttribute('aria-expanded', 'true');
  });

  it('marks a deleted issue and does not link to its card', async () => {
    await openReport(
      makeSprintReport({
        issues: [makeReportIssue('TKT-3', { outcome: 'removed', deleted: true })],
      }),
    );
    await userEvent.click(rowButton('Убрано'));
    const [item] = rowItems('Убрано');
    expect(item).toHaveTextContent('TKT-3');
    expect(item).toHaveTextContent('Задача TKT-3');
    expect(within(item!).getByText('Удалена')).toBeInTheDocument();
    expect(within(item!).queryByRole('link')).not.toBeInTheDocument();
  });

  it('says that an issue of a list has no estimate', async () => {
    await openReport(
      makeSprintReport({
        issues: [
          makeReportIssue('TKT-5', {
            committed: false,
            outcome: 'carried_over',
            firstPoints: null,
            lastPoints: null,
          }),
        ],
      }),
    );
    await userEvent.click(rowButton('Добавлено после старта'));
    const [item] = rowItems('Добавлено после старта');
    expect(item).toHaveTextContent('TKT-5');
    expect(within(item!).getByText('Нет оценки')).toBeInTheDocument();
  });

  it('says how each committed and each added issue ended', async () => {
    await openReport();
    await userEvent.click(rowButton('Коммит'));
    const [first, second, third] = rowItems('Коммит');
    expect(rowItems('Коммит')).toHaveLength(3);
    expect(within(first!).getByText('5 SP')).toBeInTheDocument();
    expect(within(first!).getByText('Выполнена')).toBeInTheDocument();
    expect(within(second!).getByText('3 SP')).toBeInTheDocument();
    expect(within(second!).getByText('Перенесена')).toBeInTheDocument();
    expect(within(third!).getByText('2 SP')).toBeInTheDocument();
    expect(within(third!).getByText('Убрана')).toBeInTheDocument();

    await userEvent.click(rowButton('Добавлено после старта'));
    const [fourth] = rowItems('Добавлено после старта');
    expect(within(fourth!).getByText('Перенесена')).toBeInTheDocument();
  });

  it('shows the first and the last estimate of the changed issues', async () => {
    await openReport();
    await userEvent.click(rowButton('Изменение оценок'));
    const [item] = rowItems('Изменение оценок');
    expect(rowItems('Изменение оценок')).toHaveLength(1);
    expect(item).toHaveTextContent('TKT-2');
    expect(within(item!).getByText('3 \u2192 5 SP')).toBeInTheDocument();
  });

  it('shows a dash for an estimate that appeared after the start', async () => {
    await openReport(
      makeSprintReport({
        issues: [
          makeReportIssue('TKT-5', {
            committed: false,
            outcome: 'carried_over',
            firstPoints: null,
            lastPoints: 2,
          }),
        ],
      }),
    );
    await userEvent.click(rowButton('Изменение оценок'));
    const [item] = rowItems('Изменение оценок');
    expect(item).toHaveTextContent('TKT-5');
    expect(within(item!).getByText('\u2014 \u2192 2 SP')).toBeInTheDocument();
  });
});

const burndownSection = () => screen.findByRole('region', { name: 'Burndown' });

const burndownChart = async () =>
  within(await burndownSection()).findByRole('img', { name: /^Burndown/ });

const burndownSlots = (element: HTMLElement, slot: string) => [
  ...element.querySelectorAll(`[data-slot="burndown-${slot}"]`),
];

/** Signs in on the page of an active sprint with the given burndown. */
function withBurndown(burndown = makeBurndown(), access: ProjectAccess = LEAD_ACCESS) {
  signedIn({ ...makeSprintOverview(), sprint: burndown.sprint }, access);
  server.use(burndownIs(burndown));
}

/** The addresses of the burndown requests of the test, filled as they are sent. */
function watchBurndownReads() {
  const reads: string[] = [];
  const record = ({ request }: { request: Request }) => {
    if (request.url.endsWith('/burndown')) reads.push(request.url);
  };
  server.events.on('request:start', record);
  onTestFinished(() => server.events.removeListener('request:start', record));
  return reads;
}

describe('ProjectSprintPage: burndown of the sprint', () => {
  it('draws the low chart of the week without a legend, a table or a choice of the sprint', async () => {
    withBurndown();
    open();
    const image = await burndownChart();
    const [ideal] = burndownSlots(image, 'ideal');
    expect(ideal).toHaveClass('[stroke-dasharray:4_4]');
    // The scale goes from 0 to 23, so 20 SP and 0 SP are the ends of the ideal line.
    expect(ideal!.getAttribute('points')).toMatch(new RegExp(`^0,${100 - (20 / 23) * 100} `));
    expect(ideal!.getAttribute('points')).toMatch(/ 14,100$/);
    const [remaining] = burndownSlots(image, 'remaining');
    // The start point and the days from 4 to 11 January.
    expect(remaining!.getAttribute('points')!.split(' ')).toHaveLength(9);
    expect(
      burndownSlots(image, 'diamond').map((diamond) => diamond.getAttribute('data-date')),
    ).toEqual(['2027-01-07']);
    expect(burndownSlots(image, 'off-day')).toHaveLength(4);
    expect(image.querySelector('svg')!.parentElement).toHaveClass('h-28');

    const section = await burndownSection();
    expect(
      within(section).getByRole('heading', { level: 3, name: 'Burndown' }),
    ).toBeInTheDocument();
    expect(within(section).queryByRole('list')).not.toBeInTheDocument();
    expect(within(section).queryByRole('button')).not.toBeInTheDocument();
    expect(within(section).queryByRole('table')).not.toBeInTheDocument();
    expect(within(section).queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('shows the remaining and ideal of today in a line with the numbers of the description', async () => {
    withBurndown();
    open();
    expect(await burndownChart()).toHaveAccessibleName(
      'Burndown «Спринт 1»: сегодня осталось 21 SP, по идеальной линии на конец дня 8 SP',
    );
    expect(
      within(await burndownSection()).getByText(
        'Сегодня осталось 21 SP, по идеальной линии на конец дня 8 SP',
      ),
    ).toBeVisible();
  });

  it('stands between my check-in and the digest, after the Pulse', async () => {
    withBurndown();
    server.use(myCheckInIs({ canCheckIn: false, checkIn: makeCheckIn() }));
    open();
    const answers = await screen.findByRole('region', { name: 'Мой чек-ин' });
    const section = await burndownSection();
    expect(follows(await pulse(), answers)).toBe(true);
    expect(follows(answers, section)).toBe(true);
    expect(follows(section, await digest())).toBe(true);
  });

  it('shows the same burndown to a Viewer', async () => {
    withBurndown(makeBurndown(), VIEWER);
    open();
    const image = await burndownChart();
    expect(image).toHaveAccessibleName(
      'Burndown «Спринт 1»: сегодня осталось 21 SP, по идеальной линии на конец дня 8 SP',
    );
    expect(burndownSlots(image, 'diamond')).toHaveLength(1);
  });

  it('ends the line at today on the first day', async () => {
    withBurndown(
      makeBurndown({ today: '2027-01-04', days: makeBurndownDays([20]), scopeChanges: [] }),
    );
    open();
    const [remaining] = burndownSlots(await burndownChart(), 'remaining');
    // The start point and 4 January.
    expect(remaining!.getAttribute('points')!.split(' ')).toHaveLength(2);
    expect(
      screen.getByText('Сегодня осталось 20 SP, по идеальной линии на конец дня 18 SP'),
    ).toBeInTheDocument();
  });

  it('goes on to today for an overdue sprint, with an ideal of 0', async () => {
    const extra = ['2027-01-18', '2027-01-19'].map((date) => ({
      date,
      working: true,
      ideal: 0,
      remaining: 20,
    }));
    withBurndown(
      makeBurndown({
        today: '2027-01-19',
        days: [
          ...makeBurndownDays(Array<number>(14).fill(20)),
          ...extra,
        ] as SprintBurndownResponse['days'],
        scopeChanges: [],
      }),
    );
    open();
    const image = await burndownChart();
    expect(within(image).getByText('19 янв.')).toBeInTheDocument();
    expect(
      screen.getByText('Сегодня осталось 20 SP, по идеальной линии на конец дня 0 SP'),
    ).toBeInTheDocument();
  });

  it.each([
    ['2027-01-09', [20], 20],
    ['2027-01-10', [20, 20], 0],
  ])('says the ideal of %s for a sprint without working days', async (today, left, ideal) => {
    const sprint = {
      ...makeBurndown().sprint,
      number: 2,
      name: 'Спринт 2',
      startDate: '2027-01-09',
      endDate: '2027-01-10',
    };
    withBurndown(
      makeBurndown({
        sprint,
        today,
        start: { date: '2027-01-09', remaining: 20 },
        days: [
          { date: '2027-01-09', working: false, ideal: 20, remaining: left[0]! },
          { date: '2027-01-10', working: false, ideal: 0, remaining: left[1] ?? null },
        ] as SprintBurndownResponse['days'],
        scopeChanges: [],
      }),
    );
    open(2);
    expect(
      await screen.findByText(
        `Сегодня осталось 20 SP, по идеальной линии на конец дня ${ideal} SP`,
      ),
    ).toBeInTheDocument();
  });

  it('says «На завершении» for the burndown of a sprint that is already completed', async () => {
    signedIn();
    const burndown = makeBurndown();
    server.use(
      burndownIs({
        ...burndown,
        sprint: { ...burndown.sprint, status: 'completed' },
        today: null,
        days: makeBurndownDays([20, 15, 15, 18, 23, 21, 21, 21, 18, 16, 13]),
      }),
    );
    open();
    expect(
      await screen.findByText('На завершении осталось 13 SP, по идеальной линии на конец дня 2 SP'),
    ).toBeInTheDocument();
    expect(screen.getByText('Активный')).toBeInTheDocument();
  });

  it.each(['planned', 'completed'] as const)(
    'has no section and does not ask for the burndown on a %s sprint',
    async (status) => {
      const overview = makeSprintOverview();
      signedIn({ ...overview, sprint: { ...overview.sprint, status } });
      const reads = watchBurndownReads();
      const view = open();
      await title();
      await waitFor(() => expect(view.queryClient.isFetching()).toBe(0));
      expect(screen.queryByRole('region', { name: 'Burndown' })).not.toBeInTheDocument();
      expect(screen.queryByRole('img', { name: /^Burndown/ })).not.toBeInTheDocument();
      expect(reads).toEqual([]);
    },
  );

  it('counts issues and says why when the sprint has no estimates', async () => {
    withBurndown(
      makeBurndown({
        unit: 'issues',
        committed: 3,
        unestimatedIssues: 3,
        start: { date: '2027-01-04', remaining: 3 },
        today: '2027-01-06',
        days: makeBurndownDays([3, 2, 2]).map((day, index) => ({
          ...day,
          ideal: [2.7, 2.4, 2.1][index] ?? day.ideal,
        })) as SprintBurndownResponse['days'],
        scopeChanges: [],
      }),
    );
    open();
    const section = await burndownSection();
    expect(
      await within(section).findByText(
        'Сегодня в остатке 2 задачи, по идеальной линии на конец дня 2,1 задачи',
      ),
    ).toBeInTheDocument();
    expect(
      within(section).getByText('Задачи не оценены, поэтому burndown построен по числу задач'),
    ).toBeInTheDocument();
  });

  it('counts 0 issues and says why when no issue is left', async () => {
    withBurndown(
      makeBurndown({
        unit: 'issues',
        committed: 3,
        unestimatedIssues: 0,
        start: { date: '2027-01-04', remaining: 3 },
        today: '2027-01-05',
        days: makeBurndownDays([3, 0]).map((day, index) => ({
          ...day,
          ideal: [2.7, 2.4][index] ?? day.ideal,
        })) as SprintBurndownResponse['days'],
      }),
    );
    open();
    const section = await burndownSection();
    expect(
      await within(section).findByText(
        'Сегодня в остатке 0 задач, по идеальной линии на конец дня 2,4 задачи',
      ),
    ).toBeInTheDocument();
    expect(
      within(section).getByText(
        'В спринте не осталось задач, поэтому burndown построен по числу задач',
      ),
    ).toBeInTheDocument();
  });

  it('says how many issues have no estimate', async () => {
    withBurndown(
      makeBurndown({
        unestimatedIssues: 1,
        today: '2027-01-07',
        days: makeBurndownDays([20, 20, 20, 20]),
      }),
    );
    open();
    const section = await burndownSection();
    expect(
      await within(section).findByText(
        'Сегодня осталось 20 SP, по идеальной линии на конец дня 12 SP',
      ),
    ).toBeInTheDocument();
    expect(
      within(section).getByText('Задач без оценки: 1. В остатке они считаются за 0 SP'),
    ).toBeInTheDocument();
  });
});

/** Moves the focus forward with «Tab» until it stands on the element. */
async function tabTo(element: HTMLElement) {
  for (let step = 0; step < 50 && document.activeElement !== element; step += 1) {
    await userEvent.tab();
  }
  expect(element).toHaveFocus();
}

describe('ProjectSprintPage: the full burndown', () => {
  async function followLink() {
    withBurndown();
    server.use(startedSprintsAre([makeBurndown().sprint]));
    const view = open();
    const link = within(await burndownSection()).getByRole('link', { name: 'Полный burndown' });
    await tabTo(link);
    await userEvent.keyboard('{Enter}');
    return view;
  }

  it('opens the burndown of this sprint in the reports from the keyboard', async () => {
    const { router } = await followLink();
    expect(await screen.findByRole('list', { name: 'Легенда' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/reports');
    expect(router.state.location.search).toBe('?sprint=1');
    expect(screen.getByRole('img', { name: /^Burndown «Спринт 1»/ })).toBeInTheDocument();
  });

  it('opens the burndown when the cached list of started sprints is older than the start', async () => {
    const second = makeBurndown({
      sprint: { ...makeBurndown().sprint, number: 2, name: 'Спринт 2' },
    });
    withBurndown(second);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // Read before «Спринт 2» was started.
    queryClient.setQueryData(startedSprintsQuery(acme.id, 'TKT').queryKey, {
      sprints: [{ ...makeBurndown().sprint, status: 'completed' }],
    });
    const list = holdStartedSprints();
    server.use(list.handler, startedSprintsAre([second.sprint]));
    const { container } = renderWithProviders('/o/acme/p/TKT/sprints/2', { queryClient });
    const link = within(await burndownSection()).getByRole('link', { name: 'Полный burndown' });
    await tabTo(link);
    await userEvent.keyboard('{Enter}');

    await screen.findByRole('heading', { level: 2, name: 'Отчёты' });
    await waitFor(() => expect(list.asked).toBe(true));
    expect(screen.queryByText('Спринт не найден')).not.toBeInTheDocument();
    expect(
      container.querySelector('[aria-busy="true"] [data-slot="skeleton"]'),
    ).toBeInTheDocument();
    list.release();
    expect(await screen.findByRole('img', { name: /^Burndown «Спринт 2»/ })).toBeInTheDocument();
    expect(screen.queryByText('Спринт не найден')).not.toBeInTheDocument();
  });

  it('returns to the sprint page and its burndown with «Назад»', async () => {
    const { router } = await followLink();
    await screen.findByRole('list', { name: 'Легенда' });
    await act(() => router.navigate(-1));
    expect(await title()).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1');
    expect(await burndownChart()).toBeInTheDocument();
  });
});

describe('ProjectSprintPage: loading of the burndown', () => {
  const link = (section: HTMLElement) =>
    within(section).getByRole('link', { name: 'Полный burndown' });

  it('shows a skeleton and the link while the rest of the page is ready', async () => {
    signedIn(
      makeSprintOverview({
        progress: { issues: 3, doneIssues: 1, points: 8, donePoints: 5, unestimatedIssues: 0 },
      }),
    );
    server.use(
      http.get(BURNDOWN_PATH, async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    open();
    const section = await burndownSection();
    expect(section.querySelector('[aria-busy="true"] [data-slot="skeleton"]')).toBeInTheDocument();
    expect(link(section)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Спринт 1' })).toBeInTheDocument();
    expect(screen.getByText('SP: 5 из 8')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Открыть доску' })).toBeInTheDocument();
  });

  it('says that the burndown has not loaded next to the working page and loads it on a retry', async () => {
    signedIn(
      makeSprintOverview({
        progress: { issues: 3, doneIssues: 1, points: 8, donePoints: 5, unestimatedIssues: 0 },
      }),
    );
    server.use(burndownFails(500));
    open();
    const section = await burndownSection();
    expect(await within(section).findByText('Не удалось загрузить burndown')).toBeInTheDocument();
    expect(link(section)).toBeInTheDocument();
    const restOfThePage = async () => {
      expect(await pulse()).toHaveTextContent('100 из 100');
      expect(screen.getByText('SP: 5 из 8')).toBeInTheDocument();
      expect(await digest()).toBeInTheDocument();
    };
    await restOfThePage();
    server.use(burndownIs(makeBurndown()));
    await userEvent.click(within(section).getByRole('button', { name: 'Повторить' }));
    expect(await burndownChart()).toBeInTheDocument();
    expect(within(section).queryByText('Не удалось загрузить burndown')).not.toBeInTheDocument();
    await restOfThePage();
  });

  it('explains that a sprint over 366 days has no burndown, without «Повторить»', async () => {
    signedIn();
    server.use(burndownFails(409, 'SPRINT_TOO_LONG'));
    open();
    const section = await burndownSection();
    expect(
      await within(section).findByText('Burndown не строится для спринта длиннее 366 дней'),
    ).toBeInTheDocument();
    expect(within(section).queryByRole('button')).not.toBeInTheDocument();
    expect(within(section).queryByText('Не удалось загрузить burndown')).not.toBeInTheDocument();
    expect(link(section)).toBeInTheDocument();
    expect(await pulse()).toHaveTextContent('100 из 100');
    expect(screen.getByRole('link', { name: 'Открыть доску' })).toBeInTheDocument();
  });

  it('keeps the old chart and says nothing after a failed refetch', async () => {
    onTestFinished(() => focusManager.setFocused(undefined));
    signedIn();
    server.use(burndownIs(makeBurndown()));
    const view = open();
    await burndownChart();
    const reads = watchBurndownReads();
    server.use(burndownFails(500));
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await waitFor(() => expect(reads).toHaveLength(1));
    await waitFor(() => expect(view.queryClient.isFetching()).toBe(0));
    const section = await burndownSection();
    expect(
      within(section).getByText('Сегодня осталось 21 SP, по идеальной линии на конец дня 8 SP'),
    ).toBeInTheDocument();
    expect(within(section).getByRole('img', { name: /^Burndown/ })).toBeInTheDocument();
    expect(within(section).queryByText('Не удалось загрузить burndown')).not.toBeInTheDocument();
    expect(within(section).queryByRole('button')).not.toBeInTheDocument();
  });

  it('replaces the old chart with the explanation when the sprint has become too long', async () => {
    onTestFinished(() => focusManager.setFocused(undefined));
    signedIn();
    server.use(burndownIs(makeBurndown()));
    open();
    await burndownChart();
    server.use(burndownFails(409, 'SPRINT_TOO_LONG'));
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    expect(
      await screen.findByText('Burndown не строится для спринта длиннее 366 дней'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /^Burndown/ })).not.toBeInTheDocument();
  });
});

describe('ProjectSprintPage: freshness of the burndown', () => {
  afterEach(() => vi.useRealTimers());

  const WEEK_START = makeBurndown({
    today: '2027-01-04',
    days: makeBurndownDays([20]),
    scopeChanges: [],
  });
  const AFTER_TKT_1 = makeBurndown({
    today: '2027-01-05',
    days: makeBurndownDays([20, 15]),
    scopeChanges: [],
  });
  /** The page with the query client of the app. */
  const openApp = () =>
    renderWithProviders('/o/acme/p/TKT/sprints/1', { queryClient: createQueryClient() });

  it('reads the burndown again on the return to the browser tab', async () => {
    onTestFinished(() => focusManager.setFocused(undefined));
    signedIn();
    server.use(burndownIs(WEEK_START));
    openApp();
    expect(
      await screen.findByText('Сегодня осталось 20 SP, по идеальной линии на конец дня 18 SP'),
    ).toBeInTheDocument();
    server.use(burndownIs(AFTER_TKT_1));
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    expect(
      await screen.findByText('Сегодня осталось 15 SP, по идеальной линии на конец дня 16 SP'),
    ).toBeInTheDocument();
  });

  it('asks for nothing more during a minute without actions', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    signedIn();
    const reads = watchBurndownReads();
    openApp();
    await burndownChart();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(reads).toHaveLength(1);
  });

  it('removes the section after the completion of the sprint on the page', async () => {
    const overview = makeSprintOverview();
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
                sprint: { ...overview.sprint, status: 'completed' },
                completedPoints: 0,
                progress: null,
              }
            : overview,
        ),
      ),
      http.get('*/api/organizations/:orgId/projects/:key/board', () =>
        HttpResponse.json({ sprint: overview.sprint, issues: [] }),
      ),
      backlogIs([]),
      sprintIsCompleted(overview.sprint, () => {
        completed = true;
      }),
    );
    open();
    await burndownChart();
    await userEvent.click(screen.getByRole('button', { name: 'Завершить спринт' }));
    const dialog = await screen.findByRole('dialog', { name: 'Завершить «Спринт 1»' });
    await within(dialog).findByText(/^Коммит:/);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Завершить спринт' }));

    expect(await screen.findByText('Завершён')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Burndown' })).not.toBeInTheDocument();
  });
});
