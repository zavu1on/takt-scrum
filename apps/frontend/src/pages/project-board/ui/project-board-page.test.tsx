import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BoardResponse, ProjectAccess, SprintPulseResponse } from '@takt/contracts';
import { delay, http, HttpResponse } from 'msw';
import { createQueryClient } from '@/app/query-client';
import { issueKeys } from '@/entities/issue';
import { commentsAre } from '@/test/comments';
import {
  backlogIs,
  backlogSectionsAre,
  issueDetailIs,
  issueIsMoved,
  issueIsMovedOnBoard,
  issueMoveOnBoardFails,
  issueIsBlocked,
  issueIsDeleted,
  issueUpdates,
  labelsAre,
  makeBoardIssue,
  makeIssue,
  makeIssueDetail,
  makeSprint,
  makeSprintSection,
} from '@/test/issues';
import {
  makeSprintOverview,
  sprintDefaultsAre,
  sprintIsCompleted,
  sprintIsStarted,
  sprintOverviewIs,
} from '@/test/sprints';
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
  makeProjectMember,
  projectDetailIs,
  projectMembersAre,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { checkInIsAccepted, myCheckInIs } from '@/test/check-ins';
import { makeSprintPulse, SPRINT_PULSE_PATH, sprintPulseFails, sprintPulseIs } from '@/test/pulse';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs, meHeld } from '@/test/users';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });
const VIEWER: ProjectAccess = { role: 'viewer', scrumRole: null, permissions: ['view'] };

function signedIn(
  issues = [makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })],
  access: ProjectAccess = LEAD_ACCESS,
) {
  // One sprint for all reads of the board, so that a refetch keeps the key of its Pulse.
  const sprint = makeSprint({ name: 'Спринт 1', number: 1, status: 'active' });
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, access),
    projectVisitsAccepted(),
    http.get('*/api/organizations/:orgId/projects/:key/board', () =>
      HttpResponse.json({ sprint, issues }),
    ),
    commentsAre([]),
    // The values of the board filters.
    backlogIs([]),
    projectMembersAre([]),
    labelsAre([]),
  );
}

function openCardDetail() {
  server.use(issueDetailIs(makeIssueDetail({ key: 'TKT-1', title: 'Форма входа' })));
}

// The panel is not modal and its title is also a button, so the card is searched on the board only.
const card = async () => {
  const column = await screen.findByRole('region', { name: /^To Do/ });
  return within(column).findByRole('button', { name: /Форма входа/ });
};

describe('ProjectBoardPage', () => {
  it('opens the card over the board by a click', async () => {
    signedIn();
    openCardDetail();
    const { router } = renderWithProviders('/o/acme/p/TKT/board');
    await userEvent.click(await card());
    expect(await screen.findByRole('dialog', { name: /TKT-1/ })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board/issues/TKT-1');
    expect(screen.getByRole('heading', { name: 'Спринт 1' })).toBeInTheDocument();
  });

  it('opens the card by Enter', async () => {
    signedIn();
    openCardDetail();
    const { router } = renderWithProviders('/o/acme/p/TKT/board');
    (await card()).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board/issues/TKT-1'),
    );
    expect(await screen.findByRole('dialog', { name: /TKT-1/ })).toBeInTheDocument();
  });

  it('shows the board with the open card after a reload of the address', async () => {
    signedIn();
    openCardDetail();
    renderWithProviders('/o/acme/p/TKT/board/issues/TKT-1');
    const panel = await screen.findByRole('dialog', { name: /TKT-1/ });
    await within(panel).findByRole('heading', { level: 2, name: 'Форма входа' });
    expect(await card()).toBeInTheDocument();
  });

  it('closes the panel by Esc and puts the focus on the card', async () => {
    signedIn();
    openCardDetail();
    const { router } = renderWithProviders('/o/acme/p/TKT/board/issues/TKT-1');
    const panel = await screen.findByRole('dialog', { name: /TKT-1/ });
    await within(panel).findByRole('heading', { level: 2, name: 'Форма входа' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board'));
    await waitFor(async () => expect(await card()).toHaveFocus());
  });

  it('moves the card to Review after the status is changed in the panel', async () => {
    const issues = [
      makeBoardIssue({
        key: 'TKT-1',
        title: 'Форма входа',
        status: 'todo',
        aging: { days: 5, level: 'high' },
      }),
    ];
    const detail = makeIssueDetail({ key: 'TKT-1', title: 'Форма входа', status: 'todo' });
    signedIn(issues);
    server.use(
      issueDetailIs(detail),
      issueUpdates(detail, (request) => {
        // A new status starts the count of the server again.
        issues[0] = { ...issues[0]!, status: request.status ?? 'todo', aging: null };
      }),
    );
    renderWithProviders('/o/acme/p/TKT/board/issues/TKT-1');
    const panel = await screen.findByRole('dialog', { name: /TKT-1/ });
    await within(panel).findByRole('heading', { level: 2, name: 'Форма входа' });
    const status = within(panel).getByText('Статус', { selector: 'dt' })
      .nextElementSibling as HTMLElement;
    await userEvent.click(within(status).getByRole('combobox'));
    await userEvent.click(await screen.findByRole('option', { name: 'Review' }));
    const review = await screen.findByRole('region', { name: /^Review/ });
    await waitFor(() => expect(within(review).getByText('Форма входа')).toBeInTheDocument());
    expect(within(review).queryByText(/Застой/)).not.toBeInTheDocument();
  });

  it('opens the backlog from the empty state', async () => {
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/board', () =>
        HttpResponse.json({ sprint: null, issues: [] }),
      ),
      http.get('*/api/organizations/:orgId/projects/:key/backlog', () =>
        HttpResponse.json({ sections: [] }),
      ),
    );
    const { router } = renderWithProviders('/o/acme/p/TKT/board');
    await userEvent.click(await screen.findByRole('link', { name: 'Спланировать' }));
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
  });

  it('offers to retry when the organization cannot be loaded', async () => {
    signedIn();
    let fails = true;
    server.use(
      http.get('*/api/organizations/:orgId', () =>
        fails
          ? HttpResponse.json(
              { statusCode: 500, error: 'Error', message: 'Failed' },
              { status: 500 },
            )
          : HttpResponse.json(makeOrganizationDetail(acme)),
      ),
    );
    renderWithProviders('/o/acme/p/TKT/board');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Не удалось загрузить доску');
    fails = false;
    await userEvent.click(within(alert).getByRole('button', { name: 'Повторить' }));

    expect(await card()).toBeInTheDocument();
  });

  it('opens the panel of a card for a viewer', async () => {
    signedIn(undefined, VIEWER);
    openCardDetail();
    renderWithProviders('/o/acme/p/TKT/board');
    await userEvent.click(await card());
    expect(await screen.findByRole('dialog', { name: /TKT-1/ })).toBeInTheDocument();
  });

  it('marks the card under the panel when the issue is blocked and unblocked in it', async () => {
    const issues = [makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })];
    const detail = makeIssueDetail({ key: 'TKT-1', title: 'Форма входа' });
    signedIn(issues);
    server.use(
      issueDetailIs(detail),
      backlogIs([]),
      labelsAre([]),
      projectMembersAre([]),
      issueIsBlocked(detail, [], ({ reason }) => {
        issues[0] = { ...issues[0]!, blocker: { reason, blockingIssue: null } };
      }),
      http.delete('*/api/organizations/:orgId/projects/:key/issues/:issueRef/blocker', () => {
        issues[0] = { ...issues[0]!, blocker: null };
        return HttpResponse.json({ ...detail, blocker: null });
      }),
    );
    renderWithProviders('/o/acme/p/TKT/board/issues/TKT-1');
    const panel = await screen.findByRole('dialog', { name: /TKT-1/ });
    await within(panel).findByRole('heading', { level: 2, name: 'Форма входа' });
    const user = userEvent.setup();

    await user.click(within(panel).getByRole('button', { name: 'Заблокировать' }));
    await user.type(await screen.findByRole('textbox', { name: 'Причина' }), 'Ждём API');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(async () => expect(await card()).toHaveTextContent('Заблокировано'));

    await user.click(within(panel).getByRole('button', { name: 'Снять блокировку' }));

    await waitFor(async () => expect(await card()).not.toHaveTextContent('Заблокировано'));
  });
});

describe('ProjectBoardPage: aging marks', () => {
  const stale = makeBoardIssue({
    key: 'TKT-1',
    title: 'Форма входа',
    status: 'todo',
    aging: { days: 3, level: 'low' },
  });

  it('puts the aging mark into the accessible name of the card', async () => {
    signedIn([stale]);
    renderWithProviders('/o/acme/p/TKT/board');

    expect(await card()).toHaveAccessibleName(/Застой 3 дн\./);
  });

  it('shows the mark again when the server rejects a move by the keys', async () => {
    const issue = makeBoardIssue({
      ...stale,
      status: 'in_progress',
      aging: { days: 5, level: 'high' },
    });
    signedIn([issue]);
    let reads = 0;
    let answer = () => {};
    server.use(
      // Only the first read works, so the rollback alone decides what the card shows.
      http.get('*/api/organizations/:orgId/projects/:key/board', () => {
        reads += 1;
        return reads === 1
          ? HttpResponse.json({ sprint: makeSprint({ status: 'active' }), issues: [issue] })
          : HttpResponse.json(
              { statusCode: 500, error: 'Error', message: 'Failed' },
              { status: 500 },
            );
      }),
      http.put(
        '*/api/organizations/:orgId/projects/:key/issues/:issueRef/board-status',
        async () => {
          await new Promise<void>((resolve) => (answer = resolve));
          return HttpResponse.json(
            { statusCode: 500, error: 'Error', message: 'Failed' },
            { status: 500 },
          );
        },
      ),
    );
    renderWithProviders('/o/acme/p/TKT/board');
    const cardIn = async (column: RegExp) =>
      within(await screen.findByRole('region', { name: column })).findByRole('button', {
        name: /Форма входа/,
      });
    (await cardIn(/^In Progress/)).focus();

    await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}');

    await waitFor(async () => expect(await cardIn(/^Review/)).not.toHaveTextContent('Застой'));
    answer();
    await waitFor(async () =>
      expect(await cardIn(/^In Progress/)).toHaveTextContent('Застой 5 дн.'),
    );
  });

  it('keeps only the aging mark after the issue is unblocked in the panel', async () => {
    const issues = [
      makeBoardIssue({
        ...stale,
        blocker: { reason: 'Ждём API', blockingIssue: null },
        aging: { days: 4, level: 'medium' },
      }),
    ];
    const detail = makeIssueDetail({
      key: 'TKT-1',
      title: 'Форма входа',
      blocker: { reason: 'Ждём API', blockingIssue: null },
    });
    signedIn(issues);
    server.use(
      issueDetailIs(detail),
      http.delete('*/api/organizations/:orgId/projects/:key/issues/:issueRef/blocker', () => {
        issues[0] = { ...issues[0]!, blocker: null };
        return HttpResponse.json({ ...detail, blocker: null });
      }),
    );
    renderWithProviders('/o/acme/p/TKT/board/issues/TKT-1');
    const panel = await screen.findByRole('dialog', { name: /TKT-1/ });
    await within(panel).findByRole('heading', { level: 2, name: 'Форма входа' });
    await waitFor(async () => expect(await card()).toHaveTextContent('Заблокировано'));

    await userEvent.click(within(panel).getByRole('button', { name: 'Снять блокировку' }));

    await waitFor(async () => expect(await card()).not.toHaveTextContent('Заблокировано'));
    expect(await card()).toHaveTextContent('Застой 4 дн.');
  });
});

describe('ProjectBoardPage: a new day of the organization', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const MINUTE = 60_000;

  const sprint = makeSprint({ status: 'active' });
  const issue = makeBoardIssue({ key: 'TKT-1', title: 'Форма входа' });
  const quiet = {
    3: { ...issue, aging: { days: 3, level: 'low' } },
    4: { ...issue, aging: { days: 4, level: 'medium' } },
  } as const;

  /**
   * Opens the board of an organization in Moscow at the given moment. The test changes what the
   * server answers and counts the reads of the board.
   */
  async function openAt(now: string) {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(now) });
    const api = { days: 3 as 3 | 4, fails: false, reads: 0 };
    signedIn();
    server.use(
      organizationDetailIs({ ...makeOrganizationDetail(acme), timezone: 'Europe/Moscow' }),
      http.get('*/api/organizations/:orgId/projects/:key/board', () => {
        api.reads += 1;
        return api.fails
          ? HttpResponse.json(
              { statusCode: 500, error: 'Error', message: 'Failed' },
              { status: 500 },
            )
          : HttpResponse.json({ sprint, issues: [quiet[api.days]] });
      }),
    );
    renderWithProviders('/o/acme/p/TKT/board');
    await waitFor(async () => expect(await card()).toHaveTextContent('Застой 3 дн.'));
    return api;
  }

  // Thursday 7 January 2027, 23:59 in Moscow.
  const BEFORE_MIDNIGHT = '2027-01-07T20:59:00Z';

  it('reads the board once after midnight and shows the marks of the new day', async () => {
    const api = await openAt(BEFORE_MIDNIGHT);
    api.days = 4;

    await pass(2 * MINUTE);

    await waitFor(async () => expect(await card()).toHaveTextContent('Застой 4 дн.'));
    expect((await card()).querySelector('svg.lucide-clock-alert')).toBeInTheDocument();
    await pass(10 * MINUTE);
    expect(api.reads).toBe(2);
  });

  it('does not read the board again during the same day', async () => {
    // 10:00 in Moscow.
    const api = await openAt('2027-01-07T07:00:00Z');

    await pass(60 * MINUTE);

    expect(api.reads).toBe(1);
  });

  it('keeps the cards after a failed read and tries again a minute later', async () => {
    const api = await openAt(BEFORE_MIDNIGHT);
    api.days = 4;
    api.fails = true;

    await pass(2 * MINUTE);

    expect(api.reads).toBeGreaterThan(1);
    expect(await card()).toHaveTextContent('Застой 3 дн.');
    expect(screen.queryByText('Не удалось загрузить доску')).not.toBeInTheDocument();

    api.fails = false;
    await pass(MINUTE);

    await waitFor(async () => expect(await card()).toHaveTextContent('Застой 4 дн.'));
  });

  it('asks nothing while the tab is hidden and reads the board on the return', async () => {
    // Thursday 18:00 in Moscow.
    const api = await openAt('2027-01-07T15:00:00Z');
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const changeVisibility = () =>
      act(() => {
        document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
      });
    changeVisibility();
    api.days = 4;

    // Friday 09:00 in Moscow.
    await pass(15 * 60 * MINUTE);
    expect(api.reads).toBe(1);

    visibility.mockReturnValue('visible');
    changeVisibility();

    await waitFor(async () => expect(await card()).toHaveTextContent('Застой 4 дн.'));
    expect(api.reads).toBe(2);
  });

  it('still reads the new day after a rejected move wrote to the cached board', async () => {
    const api = await openAt(BEFORE_MIDNIGHT);
    server.use(issueMoveOnBoardFails(500));
    api.fails = true;
    // Just after midnight, before the next check of the day.
    vi.setSystemTime(new Date('2027-01-07T21:00:01Z'));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    (await card()).focus();
    await user.keyboard('{Shift>}{ArrowRight}{/Shift}');
    await waitFor(() => expect(api.reads).toBe(2));
    await waitFor(async () => expect(await card()).toHaveTextContent('Застой 3 дн.'));

    api.days = 4;
    api.fails = false;
    await pass(MINUTE);

    await waitFor(async () => expect(await card()).toHaveTextContent('Застой 4 дн.'));
  });
});

describe('ProjectBoardPage with a filter', () => {
  const anna = makeProjectMember({ userId: makeUser().id, name: 'Анна', role: 'lead' });
  const vera = makeProjectMember({
    userId: '3f1c2a52-6a0e-4a3b-9d61-0a1f6a0f0a22',
    name: 'Вера',
    role: 'member',
  });
  const assignee = ({ userId, name, avatarUrl }: typeof anna) => ({ userId, name, avatarUrl });
  const issues = () => [
    makeBoardIssue({ key: 'TKT-2', type: 'bug', title: 'Падает вход', assignee: assignee(anna) }),
    makeBoardIssue({ key: 'TKT-3', type: 'story', title: 'Отчёт', assignee: assignee(vera) }),
  ];
  const detail = makeIssueDetail({
    key: 'TKT-2',
    type: 'bug',
    title: 'Падает вход',
    status: 'todo',
    assignee: assignee(anna),
  });

  function serve(board = issues()) {
    signedIn(board);
    server.use(projectMembersAre([anna, vera]), issueDetailIs(detail));
    return board;
  }

  const boardCard = async (name: RegExp = /Падает вход/) => {
    const column = await screen.findByRole('region', { name: /^To Do/ });
    return within(column).findByRole('button', { name });
  };
  const todo = () => screen.getByRole('region', { name: /^To Do/ });
  const onlyMine = () => screen.getByRole('button', { name: 'Только мои' });
  const openedPanel = async () => {
    const panel = await screen.findByRole('dialog', { name: /TKT-2/ });
    await within(panel).findByRole('heading', { level: 2, name: 'Падает вход' });
    return panel;
  };

  it('keeps the filter when a card is opened and closed by Esc', async () => {
    serve();
    const { router } = renderWithProviders('/o/acme/p/TKT/board?type=bug');
    await userEvent.click(await boardCard());
    await openedPanel();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board/issues/TKT-2');
    expect(router.state.location.search).toBe('?type=bug');

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board'));
    expect(router.state.location.search).toBe('?type=bug');
    expect(screen.getByRole('button', { name: 'Тип · 1' })).toBeInTheDocument();
    expect(within(todo()).queryByText('Отчёт')).not.toBeInTheDocument();
    await waitFor(async () => expect(await boardCard()).toHaveFocus());
  });

  it('keeps the filter when the key of the address is corrected', async () => {
    serve();
    const { router } = renderWithProviders('/o/acme/p/TKT/board/issues/tkt-2?type=bug');
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board/issues/TKT-2'),
    );
    expect(router.state.location.search).toBe('?type=bug');
  });

  it('keeps the filter when the issue of the panel is deleted', async () => {
    const board = serve();
    server.use(issueIsDeleted(() => board.splice(0, 1)));
    const user = userEvent.setup();
    const { router } = renderWithProviders('/o/acme/p/TKT/board/issues/TKT-2?type=bug');
    const panel = await openedPanel();

    await user.click(within(panel).getByRole('button', { name: 'Ещё действия' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Удалить задачу' }));
    const confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board'));
    expect(router.state.location.search).toBe('?type=bug');
  });

  it('restores «Только мои» and the type from the address', async () => {
    serve([...issues(), makeBoardIssue({ key: 'TKT-4', title: 'Экспорт', type: 'bug' })]);
    renderWithProviders(`/o/acme/p/TKT/board?assignee=${anna.userId}&type=bug`);
    expect(await boardCard()).toBeInTheDocument();
    await waitFor(() => expect(onlyMine()).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByRole('button', { name: 'Тип · 1' })).toBeInTheDocument();
    expect(within(todo()).getAllByRole('button')).toHaveLength(1);
  });

  it('shows a colleague the cards of the sender without pressing «Только мои»', async () => {
    serve();
    server.use(meAs(makeUser({ id: vera.userId, name: 'Вера' })));
    renderWithProviders(`/o/acme/p/TKT/board?assignee=${anna.userId}`);
    expect(await boardCard()).toBeInTheDocument();
    expect(within(todo()).queryByText('Отчёт')).not.toBeInTheDocument();
    const avatars = screen.getByRole('toolbar', { name: 'Исполнитель' });
    expect(await within(avatars).findByRole('button', { name: 'Анна' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await waitFor(() => expect(onlyMine()).toHaveAttribute('aria-pressed', 'false'));
  });

  it('puts both assignees into the address while the session request is held', async () => {
    serve([...issues(), makeBoardIssue({ key: 'TKT-4', title: 'Экспорт', assignee: null })]);
    const user = userEvent.setup();
    const { router } = renderWithProviders('/o/acme/p/TKT/board');
    const avatars = await screen.findByRole('toolbar', { name: 'Исполнитель' });
    const chooseVera = await within(avatars).findByRole('button', { name: 'Вера' });
    const chooseNone = within(avatars).getByRole('button', { name: 'Без исполнителя' });
    await boardCard();
    const session = meHeld(makeUser());
    server.use(session.handler);

    await user.click(chooseVera);
    await user.click(chooseNone);

    expect(new URLSearchParams(router.state.location.search).getAll('assignee')).toEqual([
      vera.userId,
      'none',
    ]);
    expect(chooseVera).toHaveAttribute('aria-pressed', 'true');
    expect(chooseNone).toHaveAttribute('aria-pressed', 'true');
    expect(within(todo()).getByText('Отчёт')).toBeInTheDocument();
    expect(within(todo()).getByText('Экспорт')).toBeInTheDocument();
    expect(within(todo()).queryByText('Падает вход')).not.toBeInTheDocument();
  });

  it('keeps the filter in the address of a card opened right after a choice', async () => {
    serve();
    const user = userEvent.setup();
    const { router } = renderWithProviders('/o/acme/p/TKT/board');
    const avatars = await screen.findByRole('toolbar', { name: 'Исполнитель' });
    const chooseAnna = await within(avatars).findByRole('button', { name: 'Анна' });
    await boardCard();
    const session = meHeld(makeUser());
    server.use(session.handler);

    await user.click(chooseAnna);
    await user.click(await boardCard());
    session.release();

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board/issues/TKT-2'),
    );
    expect(router.state.location.search).toBe(`?assignee=${anna.userId}`);
  });

  it('leaves an empty filter after a reset right after a choice', async () => {
    serve();
    const user = userEvent.setup();
    const { router } = renderWithProviders('/o/acme/p/TKT/board');
    const avatars = await screen.findByRole('toolbar', { name: 'Исполнитель' });
    const chooseVera = await within(avatars).findByRole('button', { name: 'Вера' });
    await boardCard();
    const session = meHeld(makeUser());
    server.use(session.handler);

    await user.click(chooseVera);
    expect(router.state.location.search).toBe(`?assignee=${vera.userId}`);
    await user.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));

    expect(router.state.location.search).toBe('');
    expect(chooseVera).toHaveAttribute('aria-pressed', 'false');
    expect(await boardCard()).toBeInTheDocument();
  });

  it('shows the filter of an address that was opened from outside after a choice', async () => {
    serve();
    const user = userEvent.setup();
    const { router } = renderWithProviders('/o/acme/p/TKT/board');
    const avatars = await screen.findByRole('toolbar', { name: 'Исполнитель' });
    const chooseVera = await within(avatars).findByRole('button', { name: 'Вера' });
    await user.click(chooseVera);
    await waitFor(() => expect(router.state.location.search).toContain(vera.userId));

    await act(() => router.navigate(`/o/acme/p/TKT/board?assignee=${anna.userId}`));

    expect(chooseVera).toHaveAttribute('aria-pressed', 'false');
    expect(within(avatars).getByRole('button', { name: 'Анна' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('hides a card that the panel has given to another member', async () => {
    const board = serve([
      issues()[0]!,
      makeBoardIssue({ key: 'TKT-3', title: 'Отчёт', assignee: assignee(vera) }),
    ]);
    server.use(
      issueUpdates(detail, () => (board[0] = { ...board[0]!, assignee: assignee(vera) }), {
        apply: () => ({ assignee: assignee(vera) }),
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(`/o/acme/p/TKT/board/issues/TKT-2?assignee=${anna.userId}`);
    const panel = await openedPanel();
    expect(await boardCard()).toBeInTheDocument();

    const field = within(panel).getByText('Исполнитель', { selector: 'dt' })
      .nextElementSibling as HTMLElement;
    await user.click(within(field).getByRole('combobox'));
    await user.click(await screen.findByRole('option', { name: /Вера/ }));

    await waitFor(() => expect(within(todo()).queryByText('Падает вход')).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { level: 3, name: /^To Do/ })).toHaveTextContent(
      'To Do 0 из 2',
    );
    expect(screen.getByRole('dialog', { name: /TKT-2/ })).toBeInTheDocument();
  });
});

/**
 * These tests use the client of the app. Its data stays fresh for 30 seconds, and the board must be
 * read again all the same when the user comes back to it.
 */
describe('ProjectBoardPage with the cache of the app', () => {
  const sprint = makeSprint({ name: 'Спринт 1' });

  /** Serves a board that the test can change, as other screens change it on the server. */
  function serve(initial: BoardResponse) {
    const remote = { board: initial, reads: 0 };
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/board', () => {
        remote.reads += 1;
        return HttpResponse.json(remote.board);
      }),
      labelsAre([]),
      projectMembersAre([]),
    );
    return remote;
  }

  const tab = (name: string) => screen.getByRole('link', { name });

  it('shows the sprint that was started in the backlog since the last visit', async () => {
    const api = serve({ sprint: null, issues: [] });
    server.use(
      backlogSectionsAre([
        makeSprintSection(sprint, [makeIssue({ key: 'TKT-1', storyPoints: 3 })]),
        { kind: 'backlog', issues: [] },
      ]),
      sprintIsStarted((request) => {
        api.board = { sprint: { ...sprint, ...request, status: 'active' }, issues: [] };
      }),
    );
    const user = userEvent.setup();
    renderWithProviders('/o/acme/p/TKT/board', { queryClient: createQueryClient() });

    await user.click(await screen.findByRole('link', { name: 'Спланировать' }));
    const planned = await screen.findByRole('region', { name: /Спринт 1/ });
    await user.click(within(planned).getByRole('button', { name: 'Начать спринт' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Цель спринта'), 'Запустить онбординг');
    await user.click(within(dialog).getByRole('button', { name: 'Начать спринт' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(tab('Доска'));

    expect(await screen.findByRole('heading', { name: 'Спринт 1' })).toBeInTheDocument();
  });

  it('shows an issue that was moved into the sprint in the backlog since the last visit', async () => {
    const active = { ...sprint, status: 'active' as const };
    const issue = makeIssue({ key: 'TKT-1', title: 'Форма входа' });
    const api = serve({ sprint: active, issues: [] });
    server.use(
      backlogSectionsAre([makeSprintSection(active), { kind: 'backlog', issues: [issue] }]),
      issueIsMoved(() => {
        api.board = {
          sprint: active,
          issues: [makeBoardIssue({ key: 'TKT-1', title: 'Форма входа' })],
        };
      }),
    );
    const user = userEvent.setup();
    renderWithProviders('/o/acme/p/TKT/board', { queryClient: createQueryClient() });
    await screen.findByRole('region', { name: /^To Do/ });

    await user.click(tab('Бэклог'));
    await user.click(await screen.findByRole('button', { name: 'Действия с задачей TKT-1' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Переместить в «Спринт 1»' }));
    await user.click(tab('Доска'));

    expect(await card()).toBeInTheDocument();
  });

  it('keeps a move that is in flight when the panel opens and closes', async () => {
    const api = serve({
      sprint: { ...sprint, status: 'active' },
      issues: [makeBoardIssue({ key: 'TKT-1', title: 'Форма входа' })],
    });
    openCardDetail();
    // The server never answers, so it still has the old status on every read.
    server.use(
      http.put('*/api/organizations/:orgId/projects/:key/issues/:issueRef/board-status', () =>
        delay('infinite'),
      ),
    );
    const user = userEvent.setup();
    const { router } = renderWithProviders('/o/acme/p/TKT/board', {
      queryClient: createQueryClient(),
    });
    (await card()).focus();
    await user.keyboard('{Shift>}{ArrowRight}{/Shift}');
    const moved = () =>
      within(screen.getByRole('region', { name: /^In Progress/ })).getByRole('button', {
        name: /Форма входа/,
      });
    await waitFor(() => expect(moved()).toBeInTheDocument());

    await user.click(moved());
    await screen.findByRole('dialog', { name: /TKT-1/ });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board'));

    expect(moved()).toBeInTheDocument();
    // The page is the same one on both addresses, so the board was not read again.
    expect(api.reads).toBe(1);
  });

  it('puts a move that is in flight into its column again after a visit to the backlog', async () => {
    const issue = makeBoardIssue({ key: 'TKT-1', title: 'Форма входа' });
    const api = serve({ sprint: { ...sprint, status: 'active' }, issues: [issue] });
    let answer = () => {};
    server.use(
      backlogSectionsAre([{ kind: 'backlog', issues: [] }]),
      http.put(
        '*/api/organizations/:orgId/projects/:key/issues/:issueRef/board-status',
        async () => {
          await new Promise<void>((resolve) => (answer = resolve));
          api.board = { ...api.board, issues: [{ ...issue, status: 'in_progress' }] };
          return new HttpResponse(null, { status: 204 });
        },
      ),
    );
    const user = userEvent.setup();
    renderWithProviders('/o/acme/p/TKT/board', { queryClient: createQueryClient() });
    (await card()).focus();
    await user.keyboard('{Shift>}{ArrowRight}{/Shift}');

    await user.click(tab('Бэклог'));
    await screen.findByRole('region', { name: 'Бэклог' });
    await user.click(tab('Доска'));
    await waitFor(() => expect(api.reads).toBe(2));
    answer();

    const column = await screen.findByRole('region', { name: /^In Progress/ });
    expect(await within(column).findByRole('button', { name: /Форма входа/ })).toBeInTheDocument();
  });
});

describe('ProjectBoardPage: completion of the sprint', () => {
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
  const sprint = makeSprint({
    number: 1,
    name: 'Спринт 1',
    status: 'active',
    committedPoints: 8,
  });
  const issues = [
    makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'done', storyPoints: 5 }),
    makeBoardIssue({ key: 'TKT-2', title: 'Вторая', status: 'in_progress', storyPoints: 3 }),
  ];

  function activeSprint(access?: ProjectAccess) {
    signedIn(issues, access);
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/board', () =>
        HttpResponse.json({ sprint, issues }),
      ),
    );
  }

  const completeButton = () => screen.queryByRole('button', { name: 'Завершить спринт' });

  it.each([
    ['a Lead', LEAD_ACCESS],
    ['a Scrum Master', SCRUM_MASTER],
  ])('shows «Завершить спринт» to %s', async (_, access) => {
    activeSprint(access);
    renderWithProviders('/o/acme/p/TKT/board');
    expect(await screen.findByRole('button', { name: 'Завершить спринт' })).toBeInTheDocument();
  });

  it.each([
    ['a Developer', DEVELOPER],
    ['a Viewer', VIEWER],
  ])('hides «Завершить спринт» from %s', async (_, access) => {
    activeSprint(access);
    const { queryClient } = renderWithProviders('/o/acme/p/TKT/board');
    await screen.findByRole('heading', { level: 2, name: 'Спринт 1' });
    // The permissions come with the project, so wait for it before looking for the button.
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(completeButton()).not.toBeInTheDocument();
  });

  it('lists an issue that the filter of the board hides', async () => {
    activeSprint();
    server.use(sprintDefaultsAre({ number: 2, startDate: '2027-01-18', endDate: '2027-01-31' }));
    renderWithProviders('/o/acme/p/TKT/board?type=bug');
    const open = await screen.findByRole('button', { name: 'Завершить спринт' });
    expect(screen.queryByText('Вторая')).not.toBeInTheDocument();
    await userEvent.click(open);

    const dialog = await screen.findByRole('dialog', { name: 'Завершить «Спринт 1»' });
    expect(await within(dialog).findByText('Вторая')).toBeInTheDocument();
  });

  it('opens the page of the completed sprint', async () => {
    activeSprint();
    let completed = false;
    server.use(
      // Before the overview: its path `sprints/:sprintNumber` also matches `sprints/defaults`.
      sprintDefaultsAre({ number: 2, startDate: '2027-01-18', endDate: '2027-01-31' }),
      http.get('*/api/organizations/:orgId/projects/:key/board', () =>
        HttpResponse.json(completed ? { sprint: null, issues: [] } : { sprint, issues }),
      ),
      sprintIsCompleted(sprint, () => {
        completed = true;
      }),
      sprintOverviewIs(
        makeSprintOverview({
          sprint: { ...sprint, status: 'completed' },
          completedPoints: 5,
          progress: null,
        }),
      ),
    );
    const { router } = renderWithProviders('/o/acme/p/TKT/board');
    await userEvent.click(await screen.findByRole('button', { name: 'Завершить спринт' }));
    const dialog = await screen.findByRole('dialog', { name: 'Завершить «Спринт 1»' });
    await within(dialog).findByText(/^Коммит:/);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Завершить спринт' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1'));
    expect(await screen.findByText('Завершён')).toBeInTheDocument();
    expect(screen.getByText('Коммит: 8 SP · Выполнено: 5 SP')).toBeInTheDocument();

    await userEvent.click(await screen.findByRole('link', { name: 'Начать ретро' }));

    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1/retro');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Ретро: Спринт 1' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Карточек пока нет')).toHaveLength(3);
  });
});

describe('ProjectBoardPage: the board loses the sprint while the dialog is open', () => {
  const sprint = makeSprint({ number: 1, name: 'Спринт 1', status: 'active', committedPoints: 8 });
  const issues = [makeBoardIssue({ key: 'TKT-1', status: 'done', storyPoints: 5 })];
  const another = makeSprint({ number: 2, name: 'Спринт 2', status: 'active' });
  const toast = () => screen.queryByText('Спринт уже завершён');
  const boardKey = issueKeys.board(acme.id, 'TKT');

  /** A board that the test can change on the server while the page shows the old one. */
  async function openBoard() {
    const server_ = { board: { sprint, issues } as BoardResponse };
    signedIn(issues);
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/board', () =>
        HttpResponse.json(server_.board),
      ),
      sprintOverviewIs(
        makeSprintOverview({
          sprint: { ...sprint, status: 'completed' },
          completedPoints: 5,
          progress: null,
        }),
      ),
    );
    const view = renderWithProviders('/o/acme/p/TKT/board');
    const button = await screen.findByRole('button', { name: 'Завершить спринт' });
    return { ...view, button, onServer: server_ };
  }

  async function openReadyDialog(button: HTMLElement) {
    await userEvent.click(button);
    const dialog = await screen.findByRole('dialog', { name: 'Завершить «Спринт 1»' });
    await within(dialog).findByText(/^Коммит:/);
    return dialog;
  }

  it.each([
    ['no sprint', null],
    ['another active sprint', another],
  ])('leaves for the sprint page when the opening reads %s', async (_, active) => {
    const { button, onServer, router } = await openBoard();
    onServer.board = { sprint: active, issues: [] };
    await userEvent.click(button);

    expect(await screen.findByText('Спринт уже завершён')).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['no sprint', null],
    ['another active sprint', another],
  ])('leaves for the sprint page when a refetch brings %s', async (_, active) => {
    const { button, onServer, router, queryClient } = await openBoard();
    await openReadyDialog(button);
    onServer.board = { sprint: active, issues: [] };
    void queryClient.invalidateQueries({ queryKey: boardKey });

    expect(await screen.findByText('Спринт уже завершён')).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  async function loseSprint({ onServer, queryClient }: Awaited<ReturnType<typeof openBoard>>) {
    onServer.board = { sprint: null, issues: [] };
    await queryClient.invalidateQueries({ queryKey: boardKey });
    await screen.findByRole('link', { name: 'Спланировать' });
  }

  it('stays on the board without a toast when no dialog is open', async () => {
    const view = await openBoard();
    await loseSprint(view);

    expect(toast()).not.toBeInTheDocument();
    expect(view.router.state.location.pathname).toBe('/o/acme/p/TKT/board');
  });

  it.each(['Esc', '«Отмена»'])('shows no toast after %s', async (way) => {
    const view = await openBoard();
    const dialog = await openReadyDialog(view.button);
    if (way === 'Esc') await userEvent.keyboard('{Escape}');
    else await userEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    await loseSprint(view);

    expect(toast()).not.toBeInTheDocument();
    expect(view.router.state.location.pathname).toBe('/o/acme/p/TKT/board');
  });

  it('shows no toast when the board is read while this user completes the sprint', async () => {
    const view = await openBoard();
    let release = false;
    server.use(
      http.post('*/api/organizations/:orgId/projects/:key/sprints/:id/complete', async () => {
        view.onServer.board = { sprint: null, issues: [] };
        await vi.waitUntil(() => release);
        return HttpResponse.json({ ...sprint, status: 'completed' });
      }),
    );
    const dialog = await openReadyDialog(view.button);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Завершить спринт' }));
    await view.queryClient.invalidateQueries({ queryKey: boardKey });
    release = true;

    await waitFor(() =>
      expect(view.router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1'),
    );
    expect(toast()).not.toBeInTheDocument();
  });
});

const widget = () => screen.findByRole('link', { name: /^Пульс спринта/ });

/** The working days of the sprint from 4 to 15 January. Today is 11 January, 7 January is a gap. */
const DAYS: SprintPulseResponse['cardiogram']['days'] = [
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
];

/** Opens the board with this cardiogram and returns the elements of the mini chart. */
async function openMiniChart(days = DAYS, today = '2027-01-11') {
  signedIn();
  server.use(sprintPulseIs({ score: 79, zone: 'skip', cardiogram: { today, days } }));
  renderWithProviders('/o/acme/p/TKT/board');
  const pulse = await widget();
  const points = [...pulse.querySelectorAll('[data-slot="cardiogram-point"]')].map(
    (point) => `${point.getAttribute('x1')},${point.getAttribute('y1')}`,
  );
  const lines = [...pulse.querySelectorAll('[data-slot="cardiogram-line"]')].map((line) =>
    line.getAttribute('points')!.split(' '),
  );
  const [, , width] = pulse
    .querySelector('svg[viewBox^="0 0 10 "], svg[viewBox^="0 0 2 "]')!
    .getAttribute('viewBox')!
    .split(' ')
    .map(Number);
  return { pulse, points, lines, width };
}

describe('ProjectBoardPage: Pulse widget', () => {
  it.each([
    ['Анна, the lead', LEAD_ACCESS],
    ['a Viewer', VIEWER],
  ])('shows the score and the zone to %s', async (_, access) => {
    signedIn(undefined, access);
    server.use(sprintPulseIs({ score: 79, zone: 'skip' }));
    renderWithProviders('/o/acme/p/TKT/board');
    const pulse = await widget();

    expect(pulse).toHaveTextContent('79');
    expect(within(pulse).getByText('Сбивка').querySelector('svg')).toBeInTheDocument();
    expect(pulse.querySelector('[data-slot="pulse-heart"]')).toBeInTheDocument();
    expect(pulse.querySelector('[data-slot="cardiogram-point"]')).toBeInTheDocument();
  });
});

describe('ProjectBoardPage: mini cardiogram', () => {
  it('draws five points, two lines around the gap and leaves the future days empty', async () => {
    const { points, lines, width } = await openMiniChart();

    expect(points).toHaveLength(5);
    expect(lines).toEqual([points.slice(0, 3), points.slice(3)]);
    // Ten days share the width, and the last point stands before the four future days.
    expect(width).toBe(10);
    expect(Number(points[4]!.split(',')[0])).toBeLessThan(6);
  });

  it('draws one point and no line on the first day of the sprint', async () => {
    const { points, lines } = await openMiniChart(
      [
        { date: '2027-01-04', score: 79, zone: 'skip' },
        { date: '2027-01-05', score: null, zone: null },
      ],
      '2027-01-04',
    );

    expect(points).toHaveLength(1);
    expect(lines).toEqual([]);
  });

  it('has neither a scale nor dates', async () => {
    const { pulse } = await openMiniChart();

    expect(pulse.querySelector('time')).not.toBeInTheDocument();
    // The top label of the scale. The hidden words of the name say «из 100», which is not a label.
    expect(within(pulse).queryByText('100')).not.toBeInTheDocument();
    expect(within(pulse).queryByRole('img')).not.toBeInTheDocument();
  });
});

describe('ProjectBoardPage: motion of the Pulse widget', () => {
  it('beats more often in a worse zone and stops in 5 seconds', async () => {
    const zones = [
      { score: 86, zone: 'steady' },
      { score: 72, zone: 'skip' },
      { score: 35, zone: 'arrhythmia' },
    ] as const;
    signedIn();
    const intervals: number[] = [];
    for (const { score, zone } of zones) {
      server.use(sprintPulseIs({ score, zone }));
      const view = renderWithProviders('/o/acme/p/TKT/board');
      const pulse = await widget();
      expect(pulse).toHaveTextContent(String(score));
      const heart = pulse.querySelector<HTMLElement>('[data-slot="pulse-heart"]')!;
      const interval = Number.parseFloat(heart.style.animationDuration);
      expect(interval * Number(heart.style.animationIterationCount)).toBeLessThanOrEqual(5);
      intervals.push(interval);
      view.unmount();
    }
    const [steady, skip, arrhythmia] = intervals;
    expect(skip).toBeLessThan(steady!);
    expect(arrhythmia).toBeLessThan(skip!);
  });
});

describe('ProjectBoardPage: no Pulse widget', () => {
  it('has none on a board without an active sprint', async () => {
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/board', () =>
        HttpResponse.json({ sprint: null, issues: [] }),
      ),
    );
    const { queryClient } = renderWithProviders('/o/acme/p/TKT/board');
    await screen.findByRole('link', { name: 'Спланировать' });
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));

    expect(screen.queryByRole('link', { name: /^Пульс спринта/ })).not.toBeInTheDocument();
    expect(document.querySelector('[data-slot="pulse-heart"]')).not.toBeInTheDocument();
  });
});

describe('ProjectBoardPage: from the Pulse widget to the reasons', () => {
  /** Opens the board with a Pulse of 79 and returns the widget. */
  async function openAt79() {
    signedIn();
    server.use(sprintPulseIs({ score: 79, zone: 'skip' }), sprintOverviewIs(makeSprintOverview()));
    const view = renderWithProviders('/o/acme/p/TKT/board');
    return { ...view, pulse: await widget() };
  }

  const sprintPulse = () => screen.findByRole('region', { name: 'Пульс спринта' });

  it('opens the page of the sprint by a click', async () => {
    const { pulse, router } = await openAt79();
    await userEvent.click(pulse);

    expect(await sprintPulse()).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1');
  });

  it('is reached by Tab, is named with the score and the zone and opens by Enter', async () => {
    const { pulse, router } = await openAt79();
    expect(pulse).toHaveAccessibleName('Пульс спринта: 79 из 100, Сбивка');
    // An `aria-label` would have to contain the visible «79 Сбивка» as one string (WCAG 2.5.3).
    expect(pulse).not.toHaveAttribute('aria-label');
    const user = userEvent.setup();
    for (let step = 0; step < 40 && document.activeElement !== pulse; step += 1) await user.tab();
    expect(pulse).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(await sprintPulse()).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1');
  });
});

describe('ProjectBoardPage: loading of the Pulse widget', () => {
  it('keeps the board working while the Pulse loads', async () => {
    signedIn();
    server.use(
      http.get(SPRINT_PULSE_PATH, async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    const { container } = renderWithProviders('/o/acme/p/TKT/board');

    expect(await card()).toBeInTheDocument();
    expect(container.querySelector('header [aria-busy="true"]')).toBeInTheDocument();
  });

  it('says that the Pulse has not loaded next to the cards and loads it on a retry', async () => {
    signedIn();
    server.use(sprintPulseFails(500));
    renderWithProviders('/o/acme/p/TKT/board');

    expect(await screen.findByText('Не удалось загрузить пульс')).toBeInTheDocument();
    expect(await card()).toBeInTheDocument();
    server.use(sprintPulseIs({ score: 79, zone: 'skip' }));
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await widget()).toHaveTextContent('79');
    expect(screen.queryByText('Не удалось загрузить пульс')).not.toBeInTheDocument();
  });

  it('keeps the old score when a later load fails', async () => {
    signedIn();
    server.use(sprintPulseIs({ score: 79, zone: 'skip' }));
    const { queryClient } = renderWithProviders('/o/acme/p/TKT/board');
    const pulse = await widget();
    server.use(sprintPulseFails(500));

    await act(() => queryClient.invalidateQueries());

    expect(pulse).toBeInTheDocument();
    expect(pulse).toHaveTextContent('79');
    expect(screen.queryByText('Не удалось загрузить пульс')).not.toBeInTheDocument();
  });
});

describe('ProjectBoardPage: freshness of the Pulse widget', () => {
  it('shows 72 after a check-in on the sprint page and a return to the board', async () => {
    let score = 79;
    signedIn();
    server.use(
      sprintOverviewIs(makeSprintOverview()),
      myCheckInIs({ canCheckIn: true }),
      http.get(SPRINT_PULSE_PATH, () =>
        HttpResponse.json(makeSprintPulse({ score, zone: 'skip' })),
      ),
      // The server counts the new score once it has stored the check-in.
      ...checkInIsAccepted(() => {
        score = 72;
      }),
    );
    const { router } = renderWithProviders('/o/acme/p/TKT/board', {
      queryClient: createQueryClient(),
    });
    const user = userEvent.setup();
    await waitFor(async () => expect(await widget()).toHaveTextContent('79'));

    await user.click(await widget());
    await user.click(await screen.findByRole('button', { name: 'Чек-ин' }));
    const form = within(await screen.findByRole('dialog'));
    await user.type(form.getByRole('textbox', { name: 'Что сделал' }), 'Форма входа');
    await user.type(form.getByRole('textbox', { name: 'Что планирую' }), 'Описать API');
    await user.click(form.getByRole('radio', { name: '1 из 5' }));
    await user.click(form.getByRole('button', { name: 'Отправить' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('link', { name: 'Доска' }));

    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board');
    await waitFor(async () => expect(await widget()).toHaveTextContent('72'));
  });

  it('asks for the score again on every opening of the board', async () => {
    let score = 79;
    signedIn();
    server.use(
      sprintOverviewIs(makeSprintOverview()),
      http.get(SPRINT_PULSE_PATH, () =>
        HttpResponse.json(makeSprintPulse({ score, zone: 'skip' })),
      ),
    );
    const { router } = renderWithProviders('/o/acme/p/TKT/board', {
      queryClient: createQueryClient(),
    });
    await waitFor(async () => expect(await widget()).toHaveTextContent('79'));
    await act(() => router.navigate('/o/acme/p/TKT/sprints/1'));
    await screen.findByRole('region', { name: 'Пульс спринта' });
    // Someone else changes the sprint while this user is away.
    score = 72;
    await act(() => router.navigate('/o/acme/p/TKT/board'));

    await waitFor(async () => expect(await widget()).toHaveTextContent('72'));
  });
});

describe('ProjectBoardPage: live Pulse widget', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  const nextPoll = () => act(() => vi.advanceTimersByTimeAsync(20_000));

  it('shows 76 after a block by another person, without an action of the user', async () => {
    let current = makeSprintPulse();
    signedIn();
    server.use(http.get(SPRINT_PULSE_PATH, () => HttpResponse.json(current)));
    renderWithProviders('/o/acme/p/TKT/board');
    const pulse = await widget();
    expect(pulse).toHaveTextContent('100');
    current = makeSprintPulse({ score: 76, zone: 'skip' });

    await nextPoll();

    await waitFor(() => expect(pulse).toHaveTextContent('76'));
    expect(pulse).toHaveTextContent('Сбивка');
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
    renderWithProviders('/o/acme/p/TKT/board');
    const retry = await screen.findByRole('button', { name: 'Повторить' });
    retry.focus();

    await nextPoll();
    await waitFor(() => expect(reads).toBe(2));

    expect(screen.getByText('Не удалось загрузить пульс')).toBeInTheDocument();
    expect(retry).toBeInTheDocument();
    expect(retry).toHaveFocus();

    release();
    await waitFor(async () => expect(await widget()).toHaveTextContent('76'));
    expect(screen.queryByText('Не удалось загрузить пульс')).not.toBeInTheDocument();
  });
});

describe('ProjectBoardPage: Pulse after the own action', () => {
  const inReview = () =>
    makeBoardIssue({
      key: 'TKT-2',
      title: 'Описать API',
      status: 'review',
      blocker: { reason: 'Ждём доступ', blockingIssue: null },
    });

  /** Presses Shift+ArrowRight on the card of TKT-2, which moves it from Review to Done. */
  async function moveToDone() {
    const review = await screen.findByRole('region', { name: /^Review/ });
    (await within(review).findByRole('button', { name: /Описать API/ })).focus();
    await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}');
  }

  it('shows 100 right after the blocked card is moved to Done', async () => {
    let current = makeSprintPulse({ score: 76, zone: 'skip' });
    signedIn([inReview()]);
    server.use(
      http.get(SPRINT_PULSE_PATH, () => HttpResponse.json(current)),
      // The server counts the new score once it has stored the move.
      issueIsMovedOnBoard(() => {
        current = makeSprintPulse();
      }),
    );
    renderWithProviders('/o/acme/p/TKT/board');
    const pulse = await widget();
    expect(pulse).toHaveTextContent('76');

    await moveToDone();

    await waitFor(() => expect(pulse).toHaveTextContent('100'));
    expect(pulse).toHaveTextContent('Ровный ритм');
  });

  it('keeps 100 when the server rejects the move', async () => {
    signedIn([inReview()]);
    server.use(issueMoveOnBoardFails(500));
    const { queryClient } = renderWithProviders('/o/acme/p/TKT/board');
    const pulse = await widget();
    expect(pulse).toHaveTextContent('100');

    await moveToDone();

    expect(await screen.findByText('Не удалось переместить задачу')).toBeInTheDocument();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(pulse).toHaveTextContent('100');
  });

  it('shows 76 right after the issue is blocked from its card', async () => {
    const detail = makeIssueDetail({ key: 'TKT-2', title: 'Описать API' });
    let current = makeSprintPulse();
    signedIn([{ ...inReview(), blocker: null }]);
    server.use(
      http.get(SPRINT_PULSE_PATH, () => HttpResponse.json(current)),
      issueDetailIs(detail),
      issueIsBlocked(detail, [], () => {
        current = makeSprintPulse({ score: 76, zone: 'skip' });
      }),
    );
    renderWithProviders('/o/acme/p/TKT/board/issues/TKT-2');
    const panel = await screen.findByRole('dialog', { name: /TKT-2/ });
    await within(panel).findByRole('heading', { level: 2, name: 'Описать API' });
    const pulse = await widget();
    expect(pulse).toHaveTextContent('100');
    const user = userEvent.setup();

    await user.click(within(panel).getByRole('button', { name: 'Заблокировать' }));
    await user.type(await screen.findByRole('textbox', { name: 'Причина' }), 'Ждём доступ');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(pulse).toHaveTextContent('76'));
  });
});
