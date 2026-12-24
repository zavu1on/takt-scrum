import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BoardResponse, ProjectAccess } from '@takt/contracts';
import { delay, http, HttpResponse } from 'msw';
import { createQueryClient } from '@/app/query-client';
import { issueKeys } from '@/entities/issue';
import { commentsAre } from '@/test/comments';
import {
  backlogIs,
  backlogSectionsAre,
  issueDetailIs,
  issueIsMoved,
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
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, access),
    projectVisitsAccepted(),
    http.get('*/api/organizations/:orgId/projects/:key/board', () =>
      HttpResponse.json({
        sprint: makeSprint({ name: 'Спринт 1', status: 'active' }),
        issues,
      }),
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
    const issues = [makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })];
    const detail = makeIssueDetail({ key: 'TKT-1', title: 'Форма входа', status: 'todo' });
    signedIn(issues);
    server.use(
      issueDetailIs(detail),
      issueUpdates(detail, (request) => {
        issues[0] = { ...issues[0]!, status: request.status ?? 'todo' };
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
