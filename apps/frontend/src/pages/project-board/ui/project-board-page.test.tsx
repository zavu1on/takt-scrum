import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BoardResponse, ProjectAccess } from '@takt/contracts';
import { delay, http, HttpResponse } from 'msw';
import { createQueryClient } from '@/app/query-client';
import { commentsAre } from '@/test/comments';
import {
  backlogIs,
  backlogSectionsAre,
  issueDetailIs,
  issueIsMoved,
  issueIsBlocked,
  issueUpdates,
  labelsAre,
  makeBoardIssue,
  makeIssue,
  makeIssueDetail,
  makeSprint,
  makeSprintSection,
} from '@/test/issues';
import { sprintIsStarted } from '@/test/sprints';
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
import { makeUser, meAs } from '@/test/users';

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
