import { commentsAre } from '@/test/comments';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import {
  backlogIs,
  backlogSectionsAre,
  issueDetailFails,
  issueIsMoved,
  issueDetailIs,
  issueNotFound,
  issueUpdates,
  labelsAre,
  makeIssue,
  makeIssueDetail,
  makeLabel,
  makeSprint,
  makeSprintSection,
} from '@/test/issues';
import { sprintDefaultsAre, sprintIsCreated, sprintIsStarted } from '@/test/sprints';
import type { BacklogResponse, ProjectAccess } from '@takt/contracts';
import { moveIssueToSection } from '@/entities/issue';
import { http, HttpResponse } from 'msw';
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

describe('ProjectBacklogPage', () => {
  it('shows the backlog section under the project header', async () => {
    server.use(
      meAs(makeUser()),
      organizationsAre([acme]),
      visitsAccepted(),
      organizationDetailIs(makeOrganizationDetail(acme)),
      projectsAre([tkt]),
      projectDetailIs(tkt),
      projectVisitsAccepted(),
      backlogIs([makeIssue({ key: 'TKT-1', type: 'bug', title: 'Падает вход', storyPoints: 5 })]),
    );
    const { router } = renderWithProviders('/o/acme/p/TKT');
    expect(await screen.findByRole('region', { name: 'Бэклог' })).toBeInTheDocument();
    expect(await screen.findByText('Падает вход')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
  });

  describe('filters in the address', () => {
    const BUG = makeIssue({ key: 'TKT-1', type: 'bug', title: 'Падает вход' });
    const STORY = makeIssue({ key: 'TKT-2', type: 'story', title: 'Онбординг' });
    const listedKeys = () =>
      within(screen.getByRole('list', { name: 'Бэклог' }))
        .getAllByRole('listitem')
        .map((row) => /TKT-\d+/.exec(row.textContent ?? '')?.[0]);

    function signedIn(issues = [BUG, STORY]) {
      server.use(
        meAs(makeUser()),
        organizationsAre([acme]),
        visitsAccepted(),
        organizationDetailIs(makeOrganizationDetail(acme)),
        projectsAre([tkt]),
        projectDetailIs(tkt),
        projectVisitsAccepted(),
        projectMembersAre([]),
        labelsAre([]),
        backlogIs(issues),
      );
    }

    it('shows the type from the address as chosen and lists only its issues', async () => {
      signedIn();
      renderWithProviders('/o/acme/p/TKT/backlog?type=bug');
      expect(await screen.findByRole('button', { name: 'Тип · 1' })).toBeInTheDocument();
      expect(listedKeys()).toEqual(['TKT-1']);
    });

    it('puts both types into the address while the session request is held', async () => {
      signedIn([BUG, STORY, makeIssue({ key: 'TKT-3', type: 'task', title: 'Экспорт' })]);
      const user = userEvent.setup();
      const { router } = renderWithProviders('/o/acme/p/TKT/backlog');
      await user.click(await screen.findByRole('button', { name: 'Тип' }));
      const bug = await screen.findByRole('option', { name: /Bug/ });
      const story = screen.getByRole('option', { name: /Story/ });
      const session = meHeld(makeUser());
      server.use(session.handler);

      await user.click(bug);
      await user.click(story);

      expect(new URLSearchParams(router.state.location.search).getAll('type')).toEqual([
        'bug',
        'story',
      ]);
      expect(bug).toHaveAttribute('data-checked', 'true');
      expect(story).toHaveAttribute('data-checked', 'true');
      expect(listedKeys()).toEqual(['TKT-1', 'TKT-2']);
    });

    it('keeps the filter in the address of a card opened right after a choice', async () => {
      signedIn();
      server.use(issueDetailIs(makeIssueDetail({ ...BUG })), commentsAre([]));
      const user = userEvent.setup();
      const { router } = renderWithProviders('/o/acme/p/TKT/backlog');
      await user.click(await screen.findByRole('button', { name: 'Тип' }));
      const bug = await screen.findByRole('option', { name: /Bug/ });
      const session = meHeld(makeUser());
      server.use(session.handler);

      await user.click(bug);
      await user.keyboard('{Escape}');
      await user.click(screen.getByText('Падает вход'));
      session.release();

      await waitFor(() =>
        expect(router.state.location.pathname).toBe('/o/acme/p/TKT/issues/TKT-1'),
      );
      expect(router.state.location.search).toBe('?type=bug');
    });

    it('keeps the filter and the address after the card is opened and closed by Esc', async () => {
      signedIn();
      server.use(issueDetailIs(makeIssueDetail({ ...BUG })), commentsAre([]));
      const { router } = renderWithProviders('/o/acme/p/TKT/backlog?type=bug');
      await userEvent.click(await screen.findByText('Падает вход'));
      const card = await screen.findByRole('dialog', { name: /TKT-1/ });
      expect(router.state.location.search).toBe('?type=bug');
      await within(card).findByRole('heading', { level: 2, name: 'Падает вход' });
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog'));
      expect(router.state.location.search).toBe('?type=bug');
      expect(screen.getByRole('button', { name: 'Тип · 1' })).toBeInTheDocument();
      expect(listedKeys()).toEqual(['TKT-1']);
    });

    it('ignores an unknown type and an unknown label without an error', async () => {
      signedIn();
      server.use(labelsAre([makeLabel({ name: 'backend' })]));
      renderWithProviders(
        '/o/acme/p/TKT/backlog?type=bug&type=unknown&label=8c3e4f74-0000-4000-8000-000000000000',
      );
      expect(await screen.findByRole('button', { name: 'Тип · 1' })).toBeInTheDocument();
      expect(await screen.findByRole('button', { name: 'Метка' })).toBeInTheDocument();
      expect(listedKeys()).toEqual(['TKT-1']);
      expect(screen.queryByText('Не удалось загрузить бэклог')).not.toBeInTheDocument();
    });

    it('drops the row from the filtered list after the assignee changes and keeps the card open', async () => {
      const vera = makeProjectMember({ name: 'Вера', role: 'member' });
      const first = makeIssue({ key: 'TKT-1', title: 'Падает вход' });
      const issues = [first, makeIssue({ key: 'TKT-2', title: 'Онбординг' })];
      const card = makeIssueDetail({ ...first });
      signedIn(issues);
      server.use(
        projectMembersAre([vera]),
        issueDetailIs(card),
        commentsAre([]),
        issueUpdates(
          card,
          (request) => {
            issues[0] = { ...first, assigneeId: request.assigneeId ?? null };
          },
          {
            apply: (request) => ({
              assignee: { userId: request.assigneeId ?? '', name: 'Вера', avatarUrl: null },
            }),
          },
        ),
      );
      renderWithProviders('/o/acme/p/TKT/issues/TKT-1?assignee=none');
      const panel = await screen.findByRole('dialog', { name: /TKT-1/ });
      await within(panel).findByRole('heading', { level: 2, name: 'Падает вход' });
      expect(listedKeys()).toEqual(['TKT-1', 'TKT-2']);
      const assignee = within(panel).getByText('Исполнитель', { selector: 'dt' })
        .nextElementSibling as HTMLElement;
      await userEvent.click(within(assignee).getByRole('combobox'));
      await userEvent.click(await screen.findByRole('option', { name: /Вера/ }));
      await waitFor(() => expect(listedKeys()).toEqual(['TKT-2']));
      expect(screen.getByRole('dialog', { name: /TKT-1/ })).toBeInTheDocument();
    });
  });

  describe('issue panel', () => {
    const TKT_1 = makeIssue({ key: 'TKT-1', title: 'Падает вход' });
    const TKT_2 = makeIssue({ key: 'TKT-2', title: 'Онбординг' });

    function signedIn() {
      server.use(
        meAs(makeUser()),
        organizationsAre([acme]),
        visitsAccepted(),
        organizationDetailIs(makeOrganizationDetail(acme)),
        projectsAre([tkt]),
        projectDetailIs(tkt),
        projectVisitsAccepted(),
        projectMembersAre([]),
        labelsAre([]),
        backlogIs([TKT_1, TKT_2]),
      );
    }

    const panel = () => screen.findByRole('dialog', { name: /TKT-1/ });

    it('shows the backlog and the card of the issue from the address', async () => {
      signedIn();
      server.use(issueDetailIs(makeIssueDetail({ ...TKT_1 })), commentsAre([]));
      renderWithProviders('/o/acme/p/TKT/issues/TKT-1');
      const card = await panel();
      expect(
        await within(card).findByRole('heading', { level: 2, name: 'Падает вход' }),
      ).toBeInTheDocument();
      expect(within(card).getByText('TKT-1')).toBeInTheDocument();
      expect(await screen.findByRole('list', { name: 'Бэклог' })).toBeInTheDocument();
    });

    it('puts the focus on the title and sizes the panel by the window width', async () => {
      signedIn();
      server.use(issueDetailIs(makeIssueDetail({ ...TKT_1 })), commentsAre([]));
      renderWithProviders('/o/acme/p/TKT/issues/TKT-1');
      const card = await panel();
      const title = await within(card).findByRole('heading', { level: 2, name: 'Падает вход' });
      await vi.waitFor(() => expect(title).toHaveFocus());
      expect(card).toHaveClass('w-full', 'md:w-[560px]');
    });

    it('shows a skeleton while the card loads', async () => {
      signedIn();
      server.use(
        http.get('*/api/organizations/:orgId/projects/:key/issues/:issueRef', async () => {
          await new Promise((resolve) => setTimeout(resolve, 100));
          return HttpResponse.json(makeIssueDetail({ ...TKT_1 }));
        }),
      );
      renderWithProviders('/o/acme/p/TKT/issues/TKT-1');
      const card = await panel();
      expect(card).toHaveAttribute('aria-busy', 'true');
      await within(card).findByRole('heading', { level: 2, name: 'Падает вход' });
      expect(card).toHaveAttribute('aria-busy', 'false');
    });

    it('retries after a load error', async () => {
      signedIn();
      server.use(issueDetailFails());
      renderWithProviders('/o/acme/p/TKT/issues/TKT-1');
      const card = await panel();
      expect(await within(card).findByText('Не удалось загрузить задачу')).toBeInTheDocument();
      server.use(issueDetailIs(makeIssueDetail({ ...TKT_1 })), commentsAre([]));
      await userEvent.click(within(card).getByRole('button', { name: 'Повторить' }));
      expect(
        await within(card).findByRole('heading', { level: 2, name: 'Падает вход' }),
      ).toBeInTheDocument();
    });

    it.each(['TKT-99', 'WEB-1'])(
      'says the issue %s is not found and keeps the backlog',
      async (key) => {
        signedIn();
        server.use(issueNotFound());
        renderWithProviders(`/o/acme/p/TKT/issues/${key}`);
        expect(await screen.findByText('Задача не найдена')).toBeInTheDocument();
        expect(await screen.findByRole('list', { name: 'Бэклог' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Закрыть' })).toBeInTheDocument();
      },
    );

    it('closes by the button and goes to the backlog', async () => {
      signedIn();
      server.use(issueDetailIs(makeIssueDetail({ ...TKT_1 })), commentsAre([]));
      const { router } = renderWithProviders('/o/acme/p/TKT/issues/TKT-1');
      const card = await panel();
      await userEvent.click(within(card).getByRole('button', { name: 'Закрыть' }));
      expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('closes by Esc', async () => {
      signedIn();
      server.use(issueDetailIs(makeIssueDetail({ ...TKT_1 })), commentsAre([]));
      const { router } = renderWithProviders('/o/acme/p/TKT/issues/TKT-1');
      const card = await panel();
      await within(card).findByRole('heading', { level: 2, name: 'Падает вход' });
      await userEvent.keyboard('{Escape}');
      expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    describe('opening from the backlog', () => {
      const row = async (title: string) => {
        const list = await screen.findByRole('list', { name: 'Бэклог' });
        const item = (await within(list).findByText(title)).closest('li');
        if (!item) throw new Error(`no row for ${title}`);
        return item;
      };

      function open() {
        signedIn();
        server.use(
          http.get('*/api/organizations/:orgId/projects/:key/issues/:issueRef', ({ params }) =>
            HttpResponse.json(
              makeIssueDetail(params.issueRef === 'TKT-1' ? { ...TKT_1 } : { ...TKT_2 }),
            ),
          ),
        );
      }

      it('opens the card by a click on the row and keeps both rows visible', async () => {
        open();
        const { router } = renderWithProviders('/o/acme/p/TKT/backlog');
        await userEvent.click(await row('Падает вход'));
        expect(router.state.location.pathname).toBe('/o/acme/p/TKT/issues/TKT-1');
        const card = await panel();
        expect(await within(card).findByRole('heading', { name: 'Падает вход' })).toBeVisible();
        expect(await row('Падает вход')).toHaveAttribute('aria-current', 'true');
        expect(await row('Онбординг')).not.toHaveAttribute('aria-current');
      });

      it('does not open the card by a click on the drag handle', async () => {
        open();
        const { router } = renderWithProviders('/o/acme/p/TKT/backlog');
        await row('Падает вход');
        await userEvent.click(screen.getByRole('button', { name: /Переместить TKT-1/ }));
        expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
      });

      it('opens the card by Enter on the focused row and focuses the title', async () => {
        open();
        const { router } = renderWithProviders('/o/acme/p/TKT/backlog');
        (await row('Онбординг')).focus();
        await userEvent.keyboard('{Enter}');
        expect(router.state.location.pathname).toBe('/o/acme/p/TKT/issues/TKT-2');
        const title = await screen.findByRole('heading', { level: 2, name: 'Онбординг' });
        await vi.waitFor(() => expect(title).toHaveFocus());
      });

      it('switches the card when another row is clicked', async () => {
        open();
        const { router } = renderWithProviders('/o/acme/p/TKT/issues/TKT-1');
        await userEvent.click(await row('Онбординг'));
        expect(router.state.location.pathname).toBe('/o/acme/p/TKT/issues/TKT-2');
        expect(await screen.findByRole('heading', { level: 2, name: 'Онбординг' })).toBeVisible();
      });

      it('returns the focus to the row after Esc', async () => {
        open();
        const { router } = renderWithProviders('/o/acme/p/TKT/backlog');
        (await row('Онбординг')).focus();
        await userEvent.keyboard('{Enter}');
        await vi.waitFor(async () =>
          expect(await screen.findByRole('heading', { level: 2, name: 'Онбординг' })).toHaveFocus(),
        );
        await userEvent.keyboard('{Escape}');
        expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
        await vi.waitFor(async () => expect(await row('Онбординг')).toHaveFocus());
      });

      it('returns the focus to the row after the close button', async () => {
        open();
        renderWithProviders('/o/acme/p/TKT/issues/TKT-1');
        await userEvent.click(await screen.findByRole('button', { name: 'Закрыть' }));
        await vi.waitFor(async () => expect(await row('Падает вход')).toHaveFocus());
      });
    });
  });

  describe('sprint sections', () => {
    const SCRUM_MASTER: ProjectAccess = {
      role: 'member',
      scrumRole: 'scrum_master',
      permissions: ['view', 'comment', 'edit_issues', 'manage_sprints'],
    };
    const DEVELOPER: ProjectAccess = {
      role: 'member',
      scrumRole: 'developer',
      permissions: ['view', 'comment', 'edit_issues'],
    };
    const VIEWER: ProjectAccess = { role: 'viewer', scrumRole: null, permissions: ['view'] };

    function signedInAs(access: ProjectAccess) {
      server.use(
        meAs(makeUser()),
        organizationsAre([acme]),
        visitsAccepted(),
        organizationDetailIs(makeOrganizationDetail(acme)),
        projectsAre([tkt]),
        projectDetailIs(tkt, access),
        projectVisitsAccepted(),
        projectMembersAre([]),
        labelsAre([]),
        backlogSectionsAre([
          makeSprintSection(makeSprint({ name: 'Спринт 1' })),
          { kind: 'backlog', issues: [] },
        ]),
      );
    }

    it.each([
      ['Lead', LEAD_ACCESS, true],
      ['Scrum Master', SCRUM_MASTER, true],
      ['Developer', DEVELOPER, false],
      ['Viewer', VIEWER, false],
    ])('shows the create button to %s: %s', async (_role, access, visible) => {
      signedInAs(access);
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByRole('region', { name: /Спринт 1/ });
      expect(screen.queryAllByRole('button', { name: 'Создать спринт' })).toHaveLength(
        visible ? 1 : 0,
      );
    });

    it('puts the sprint section above the backlog section', async () => {
      signedInAs(LEAD_ACCESS);
      renderWithProviders('/o/acme/p/TKT/backlog');
      const sprint = await screen.findByRole('region', { name: /Спринт 1/ });
      const backlog = await screen.findByRole('region', { name: 'Бэклог' });
      expect(
        sprint.compareDocumentPosition(backlog) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('puts the active sprint above the planned one and the backlog', async () => {
      signedInAs(LEAD_ACCESS);
      server.use(
        backlogSectionsAre([
          makeSprintSection(
            makeSprint({ name: 'Спринт 1', status: 'active', goal: 'Запустить онбординг' }),
            [makeIssue({ key: 'TKT-1', storyPoints: 5 })],
          ),
          makeSprintSection(makeSprint({ name: 'Спринт 2' })),
          { kind: 'backlog', issues: [] },
        ]),
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByRole('region', { name: /Спринт 1/ });
      const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
      expect(headings[0]).toMatch(/^Спринт 1.*Активный/);
      expect(headings[1]).toMatch(/^Спринт 2/);
      expect(headings[2]).toMatch(/^Бэклог/);
    });

    it('shows the active section above the planned one after the start from the dialog', async () => {
      const first = makeSprint({ name: 'Спринт 1' });
      const issue = makeIssue({ key: 'TKT-1', storyPoints: 5 });
      signedInAs(LEAD_ACCESS);
      server.use(
        backlogSectionsAre([
          makeSprintSection(first, [issue]),
          makeSprintSection(makeSprint({ name: 'Спринт 2' })),
          { kind: 'backlog', issues: [] },
        ]),
        sprintIsStarted((request) =>
          server.use(
            backlogSectionsAre([
              makeSprintSection({ ...first, ...request, status: 'active', committedPoints: 5 }, [
                issue,
              ]),
              makeSprintSection(makeSprint({ name: 'Спринт 2' })),
              { kind: 'backlog', issues: [] },
            ]),
          ),
        ),
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      const planned = await screen.findByRole('region', { name: /Спринт 1/ });
      await userEvent.click(within(planned).getByRole('button', { name: 'Начать спринт' }));
      const dialog = await screen.findByRole('dialog');
      await userEvent.type(within(dialog).getByLabelText('Цель спринта'), 'Запустить онбординг');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Начать спринт' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      const active = await screen.findByText('Цель: Запустить онбординг');
      const second = screen.getByRole('region', { name: /Спринт 2/ });
      expect(
        active.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(screen.getByRole('region', { name: /Спринт 1/ })).toHaveTextContent('Активный');
    });

    it('shows a created sprint above the backlog section', async () => {
      signedInAs(LEAD_ACCESS);
      server.use(
        sprintDefaultsAre({ number: 2, startDate: '2027-01-18', endDate: '2027-01-31' }),
        // After the creation the server lists the new sprint, as the refetch of the backlog shows.
        sprintIsCreated((request) =>
          server.use(
            backlogSectionsAre([
              makeSprintSection(makeSprint({ name: 'Спринт 1' })),
              makeSprintSection(makeSprint({ ...request, number: 2 })),
              { kind: 'backlog', issues: [] },
            ]),
          ),
        ),
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      await userEvent.click(await screen.findByRole('button', { name: 'Создать спринт' }));
      const name = await screen.findByLabelText('Название');
      await vi.waitFor(() => expect(name).toHaveValue('Спринт 2'));
      await userEvent.clear(name);
      await userEvent.type(name, 'Релиз 1.0');
      await userEvent.click(screen.getByRole('button', { name: 'Создать' }));
      const created = await screen.findByRole('region', { name: /Релиз 1\.0/ });
      const backlog = screen.getByRole('region', { name: 'Бэклог' });
      expect(
        created.compareDocumentPosition(backlog) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
  });

  describe('planning in the sprint sections', () => {
    const DEVELOPER: ProjectAccess = {
      role: 'member',
      scrumRole: 'developer',
      permissions: ['view', 'comment', 'edit_issues', 'rank_backlog'],
    };
    const VIEWER: ProjectAccess = { role: 'viewer', scrumRole: null, permissions: ['view'] };
    const sprint = makeSprint({ name: 'Спринт 1' });

    /** The jsdom keyboard sensor sees zero rects, so rows and empty texts are stacked by their order. */
    let restoreRects: () => void;
    beforeEach(() => {
      const original = Element.prototype.getBoundingClientRect;
      Element.prototype.getBoundingClientRect = function (this: Element) {
        const stacked = [...document.querySelectorAll('ol[aria-label] > li, [data-section-empty]')];
        const index = stacked.indexOf(this);
        if (index < 0) return original.call(this);
        const top = index * 50;
        return {
          x: 0,
          y: top,
          top,
          left: 0,
          width: 300,
          height: 40,
          right: 300,
          bottom: top + 40,
          toJSON() {},
        };
      };
      restoreRects = () => {
        Element.prototype.getBoundingClientRect = original;
      };
    });
    afterEach(() => restoreRects());

    /** Serves a backlog that follows the moves, like the server. */
    function serve(initial: BacklogResponse, access: ProjectAccess = LEAD_ACCESS) {
      let backlog = initial;
      const moves: { issueId: string; sprintId: string | null; afterIssueId: string | null }[] = [];
      server.use(
        meAs(makeUser()),
        organizationsAre([acme]),
        visitsAccepted(),
        organizationDetailIs(makeOrganizationDetail(acme)),
        projectsAre([tkt]),
        projectDetailIs(tkt, access),
        projectVisitsAccepted(),
        projectMembersAre([]),
        labelsAre([]),
        backlogSectionsAre(initial.sections),
        issueIsMoved((issueId, request) => {
          moves.push({ issueId, ...request });
          backlog = moveIssueToSection(backlog, { issueId, ...request });
          server.use(backlogSectionsAre(backlog.sections));
        }),
      );
      return moves;
    }

    async function liftInto(key: string, presses: string) {
      screen.getByRole('button', { name: `Переместить ${key}` }).focus();
      await userEvent.keyboard(' ');
      await userEvent.keyboard(presses);
      await userEvent.keyboard(' ');
    }

    it.each([
      ['dropped', ' '],
      ['cancelled', '{Escape}'],
    ])('keeps the hotkeys silent while a row is lifted, until it is %s', async (_, end) => {
      serve({
        sections: [
          makeSprintSection(sprint),
          { kind: 'backlog', issues: [makeIssue({ key: 'TKT-1' })] },
        ],
        velocity: null,
        velocitySprints: 0,
      });
      const { router } = renderWithProviders('/o/acme/p/TKT/backlog');
      const handle = await screen.findByRole('button', { name: 'Переместить TKT-1' });
      handle.focus();
      await userEvent.keyboard(' ');

      await userEvent.keyboard('ngd');

      expect(screen.queryByRole('textbox', { name: 'Новая задача' })).not.toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');

      await userEvent.keyboard(end);
      await userEvent.keyboard('n');
      expect(await screen.findByRole('textbox', { name: 'Новая задача' })).toHaveFocus();
    });

    it('puts the filter panel above the first sprint section', async () => {
      serve({
        sections: [makeSprintSection(sprint), { kind: 'backlog', issues: [] }],
        velocity: null,
        velocitySprints: 0,
      });
      renderWithProviders('/o/acme/p/TKT/backlog');
      const region = await screen.findByRole('region', { name: /Спринт 1/ });
      const search = await screen.findByRole('searchbox');
      expect(
        search.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('moves a row from the backlog into the sprint with the keyboard', async () => {
      const one = makeIssue({ key: 'TKT-1', storyPoints: 3 });
      const moves = serve({
        sections: [makeSprintSection(sprint), { kind: 'backlog', issues: [one, makeIssue()] }],
        velocity: null,
        velocitySprints: 0,
      });
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('TKT-1');
      await liftInto('TKT-1', '{ArrowUp}');
      await waitFor(() =>
        expect(moves).toEqual([{ issueId: one.id, sprintId: sprint.id, afterIssueId: null }]),
      );
      const region = screen.getByRole('region', { name: /Спринт 1/ });
      await waitFor(() => expect(region).toHaveTextContent('1 задача · 3 SP'));
      expect(within(region).getByText('TKT-1')).toBeInTheDocument();
      expect(
        within(screen.getByRole('region', { name: 'Бэклог' })).queryByText('TKT-1'),
      ).not.toBeInTheDocument();
    });

    it('moves a row from a sprint into an empty backlog with the keyboard', async () => {
      const one = makeIssue({ key: 'TKT-1' });
      const moves = serve({
        sections: [makeSprintSection(sprint, [one]), { kind: 'backlog', issues: [] }],
        velocity: null,
        velocitySprints: 0,
      });
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('TKT-1');
      await liftInto('TKT-1', '{ArrowDown}');
      await waitFor(() =>
        expect(moves).toEqual([{ issueId: one.id, sprintId: null, afterIssueId: null }]),
      );
      await waitFor(() =>
        expect(
          within(screen.getByRole('region', { name: 'Бэклог' })).getByText('TKT-1'),
        ).toBeInTheDocument(),
      );
    });

    it('moves a row from a sprint into a backlog whose issues the filter hides', async () => {
      const one = makeIssue({ key: 'TKT-1', type: 'bug' });
      const moves = serve({
        sections: [
          makeSprintSection(sprint, [one]),
          { kind: 'backlog', issues: [makeIssue({ key: 'TKT-2', type: 'story' })] },
        ],
        velocity: null,
        velocitySprints: 0,
      });
      renderWithProviders('/o/acme/p/TKT/backlog?type=bug');
      await screen.findByText('TKT-1');
      await liftInto('TKT-1', '{ArrowDown}');
      await waitFor(() =>
        expect(moves).toEqual([{ issueId: one.id, sprintId: null, afterIssueId: null }]),
      );
    });

    it('drops into a sprint with hidden issues below the last visible row', async () => {
      const story = makeIssue({ key: 'TKT-1', type: 'story' });
      const hidden = makeIssue({ key: 'TKT-2', type: 'bug' });
      const dragged = makeIssue({ key: 'TKT-3', type: 'bug' });
      const moves = serve({
        sections: [
          makeSprintSection(sprint, [story, hidden]),
          { kind: 'backlog', issues: [dragged] },
        ],
        velocity: null,
        velocitySprints: 0,
      });
      renderWithProviders('/o/acme/p/TKT/backlog?type=bug');
      await screen.findByText('TKT-3');
      // dnd-kit measures the lifted row at zero here, so a 22px move puts it below the middle of the 40px row TKT-2.
      const handle = screen.getByRole('button', { name: 'Переместить TKT-3' });
      fireEvent.pointerDown(handle, { button: 0, isPrimary: true, clientX: 10, clientY: 70 });
      fireEvent.pointerMove(document, { isPrimary: true, clientX: 10, clientY: 80 });
      fireEvent.pointerMove(document, { isPrimary: true, clientX: 10, clientY: 92 });
      fireEvent.pointerUp(document, { isPrimary: true, clientX: 10, clientY: 92 });
      await waitFor(() => expect(moves).toHaveLength(1));
      expect(moves[0]).toEqual({
        issueId: dragged.id,
        sprintId: sprint.id,
        afterIssueId: hidden.id,
      });
    });

    it('sends no request when an epic is dropped on the heading of a sprint section', async () => {
      const epic = makeIssue({ key: 'TKT-1', type: 'epic' });
      const moves = serve({
        sections: [
          makeSprintSection(sprint),
          { kind: 'backlog', issues: [makeIssue({ key: 'TKT-2' }), epic] },
        ],
        velocity: null,
        velocitySprints: 0,
      });
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('TKT-1');
      // The heading is below the empty text in the stub, outside of the list but inside the section.
      const region = screen.getByRole('region', { name: /Спринт 1/ });
      const stacked = Element.prototype.getBoundingClientRect;
      vi.spyOn(region, 'getBoundingClientRect').mockImplementation(() => ({
        ...stacked.call(region),
        top: 0,
        left: 0,
        right: 300,
        bottom: 48,
      }));

      const handle = screen.getByRole('button', { name: 'Переместить TKT-1' });
      fireEvent.pointerDown(handle, { button: 0, isPrimary: true, clientX: 10, clientY: 120 });
      fireEvent.pointerMove(document, { isPrimary: true, clientX: 10, clientY: 80 });
      fireEvent.pointerMove(document, { isPrimary: true, clientX: 10, clientY: 45 });
      fireEvent.pointerUp(document, { isPrimary: true, clientX: 10, clientY: 45 });
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(moves).toEqual([]);
    });

    it.each([
      ['Developer', DEVELOPER],
      ['Lead', LEAD_ACCESS],
    ])('gives a %s handles and menus on the sprint rows', async (_role, access) => {
      serve(
        {
          sections: [
            makeSprintSection(sprint, [makeIssue({ key: 'TKT-1' })]),
            { kind: 'backlog', issues: [] },
          ],
          velocity: null,
          velocitySprints: 0,
        },
        access,
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('TKT-1');
      expect(screen.getByRole('button', { name: 'Переместить TKT-1' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Действия с задачей TKT-1' })).toBeInTheDocument();
    });

    it('gives a Viewer neither handles nor menus', async () => {
      serve(
        {
          sections: [
            makeSprintSection(sprint, [makeIssue({ key: 'TKT-1' })]),
            { kind: 'backlog', issues: [] },
          ],
          velocity: null,
          velocitySprints: 0,
        },
        VIEWER,
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('TKT-1');
      expect(screen.queryByRole('button', { name: /Переместить/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Действия с задачей/ })).not.toBeInTheDocument();
    });

    it('opens the card by a click on a sprint row and marks the row as current', async () => {
      const issue = makeIssue({ key: 'TKT-1', title: 'Падает вход' });
      serve({
        sections: [makeSprintSection(sprint, [issue]), { kind: 'backlog', issues: [] }],
        velocity: null,
        velocitySprints: 0,
      });
      server.use(
        http.get('*/api/organizations/:orgId/projects/:key/issues/:issueRef', () =>
          HttpResponse.json(makeIssueDetail({ key: 'TKT-1', title: 'Падает вход' })),
        ),
      );
      const { router } = renderWithProviders('/o/acme/p/TKT/backlog');
      await userEvent.click(await screen.findByText('Падает вход'));
      await waitFor(() =>
        expect(router.state.location.pathname).toBe('/o/acme/p/TKT/issues/TKT-1'),
      );
      const row = within(screen.getByRole('region', { name: /Спринт 1/ }))
        .getByText('Падает вход')
        .closest('li');
      expect(row).toHaveAttribute('aria-current', 'true');
    });
  });
  describe('the active sprint section', () => {
    const active = makeSprint({ name: 'Спринт 1', status: 'active', committedPoints: 8 });
    const planned = makeSprint({ name: 'Спринт 2' });

    let restoreRects: () => void;
    beforeEach(() => {
      // The jsdom keyboard sensor sees zero rects, so rows and empty texts are stacked by their order.
      const original = Element.prototype.getBoundingClientRect;
      Element.prototype.getBoundingClientRect = function (this: Element) {
        const stacked = [...document.querySelectorAll('ol[aria-label] > li, [data-section-empty]')];
        const index = stacked.indexOf(this);
        if (index < 0) return original.call(this);
        const top = index * 50;
        return {
          x: 0,
          y: top,
          top,
          left: 0,
          width: 300,
          height: 40,
          right: 300,
          bottom: top + 40,
          toJSON() {},
        };
      };
      restoreRects = () => {
        Element.prototype.getBoundingClientRect = original;
      };
    });
    afterEach(() => restoreRects());

    function signedIn(initial: BacklogResponse) {
      let backlog = initial;
      const moves: { issueId: string; sprintId: string | null; afterIssueId: string | null }[] = [];
      /** Holds the answer to the move until `release` is called. */
      let release = () => {};
      const gate = { promise: Promise.resolve() };
      server.use(
        meAs(makeUser()),
        organizationsAre([acme]),
        visitsAccepted(),
        organizationDetailIs(makeOrganizationDetail(acme)),
        projectsAre([tkt]),
        projectDetailIs(tkt, LEAD_ACCESS),
        projectVisitsAccepted(),
        projectMembersAre([]),
        labelsAre([]),
        backlogSectionsAre(initial.sections),
        http.put(
          '*/api/organizations/:orgId/projects/:key/issues/:issueId/backlog-position',
          async ({ request, params }) => {
            const body = (await request.json()) as {
              sprintId: string | null;
              afterIssueId: string | null;
            };
            const move = { issueId: String(params.issueId), ...body };
            moves.push(move);
            await gate.promise;
            backlog = moveIssueToSection(backlog, move);
            server.use(backlogSectionsAre(backlog.sections));
            return new HttpResponse(null, { status: 204 });
          },
        ),
      );
      return {
        moves,
        hold() {
          gate.promise = new Promise<void>((resolve) => (release = resolve));
        },
        release: () => release(),
      };
    }

    async function liftInto(key: string, presses: string) {
      screen.getByRole('button', { name: `Переместить ${key}` }).focus();
      await userEvent.keyboard(' ');
      await userEvent.keyboard(presses);
      await userEvent.keyboard(' ');
    }

    const committedSections = () => [
      makeSprintSection(active, [
        makeIssue({ key: 'TKT-1', storyPoints: 5 }),
        makeIssue({ key: 'TKT-2', storyPoints: 3 }),
      ]),
      makeSprintSection(planned),
      { kind: 'backlog' as const, issues: [makeIssue({ key: 'TKT-3', storyPoints: 3 })] },
    ];

    it('shows the new scope before the server answers when a backlog row is dragged into the active sprint', async () => {
      const server_ = signedIn({
        sections: committedSections(),
        velocity: null,
        velocitySprints: 0,
      });
      server_.hold();
      renderWithProviders('/o/acme/p/TKT/backlog');
      const region = await screen.findByRole('region', { name: /Спринт 1/ });
      await within(region).findByText('TKT-1');
      expect(region).toHaveTextContent('Коммит: 8 SP · Сейчас: 8 SP');

      await liftInto('TKT-3', '{ArrowUp}{ArrowUp}{ArrowUp}');

      await waitFor(() => expect(region).toHaveTextContent('Коммит: 8 SP · Сейчас: 11 SP (+3)'));
      expect(server_.moves).toHaveLength(1);
      expect(server_.moves[0]).toMatchObject({ sprintId: active.id });
      server_.release();
    });

    it('moves a row from the active sprint into an empty planned sprint', async () => {
      const server_ = signedIn({
        sections: [
          makeSprintSection(active, [makeIssue({ key: 'TKT-1', storyPoints: 5 })]),
          makeSprintSection(planned),
          { kind: 'backlog', issues: [] },
        ],
        velocity: null,
        velocitySprints: 0,
      });
      renderWithProviders('/o/acme/p/TKT/backlog');
      const region = await screen.findByRole('region', { name: /Спринт 1/ });
      await within(region).findByText('TKT-1');

      await liftInto('TKT-1', '{ArrowDown}');

      await waitFor(() =>
        expect(server_.moves).toEqual([
          expect.objectContaining({ sprintId: planned.id, afterIssueId: null }),
        ]),
      );
      await waitFor(() =>
        expect(region).toHaveTextContent('Коммит: 8 SP · Сейчас: 0 SP (\u22128)'),
      );
    });

    it('refuses an epic lifted over the active sprint section', async () => {
      const server_ = signedIn({
        sections: [
          makeSprintSection(active, [makeIssue({ key: 'TKT-1', storyPoints: 5 })]),
          { kind: 'backlog', issues: [makeIssue({ key: 'TKT-4', type: 'epic' })] },
        ],
        velocity: null,
        velocitySprints: 0,
      });
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('TKT-4');

      await liftInto('TKT-4', '{ArrowUp}');
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(server_.moves).toEqual([]);
      expect(
        within(screen.getByRole('region', { name: 'Бэклог' })).getByText('TKT-4'),
      ).toBeInTheDocument();
    });

    it('sends no request when an epic is dropped on the heading of the active sprint section', async () => {
      const server_ = signedIn({
        sections: [
          makeSprintSection(active, [makeIssue({ key: 'TKT-1', storyPoints: 5 })]),
          {
            kind: 'backlog',
            issues: [makeIssue({ key: 'TKT-5' }), makeIssue({ key: 'TKT-4', type: 'epic' })],
          },
        ],
        velocity: null,
        velocitySprints: 0,
      });
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('TKT-4');
      // Sprint rows refuse an epic, so the nearest target left is the backlog row TKT-5. The point is inside the section but outside of its list.
      const region = screen.getByRole('region', { name: /Спринт 1/ });
      const stacked = Element.prototype.getBoundingClientRect;
      vi.spyOn(region, 'getBoundingClientRect').mockImplementation(() => ({
        ...stacked.call(region),
        top: 0,
        left: 0,
        right: 300,
        bottom: 48,
      }));

      const handle = screen.getByRole('button', { name: 'Переместить TKT-4' });
      fireEvent.pointerDown(handle, { button: 0, isPrimary: true, clientX: 10, clientY: 120 });
      fireEvent.pointerMove(document, { isPrimary: true, clientX: 10, clientY: 80 });
      fireEvent.pointerMove(document, { isPrimary: true, clientX: 10, clientY: 35 });
      fireEvent.pointerUp(document, { isPrimary: true, clientX: 10, clientY: 35 });
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(server_.moves).toEqual([]);
      expect(
        within(screen.getByRole('region', { name: 'Бэклог' })).getByText('TKT-4'),
      ).toBeInTheDocument();
    });

    it('highlights the active sprint section as the destination while a task is lifted over it', async () => {
      const server_ = signedIn({
        sections: [
          makeSprintSection(active, [makeIssue({ key: 'TKT-1', storyPoints: 5 })]),
          { kind: 'backlog', issues: [makeIssue({ key: 'TKT-3', storyPoints: 3 })] },
        ],
        velocity: null,
        velocitySprints: 0,
      });
      renderWithProviders('/o/acme/p/TKT/backlog');
      const region = await screen.findByRole('region', { name: /Спринт 1/ });
      await screen.findByText('TKT-3');

      screen.getByRole('button', { name: 'Переместить TKT-3' }).focus();
      await userEvent.keyboard(' ');
      await userEvent.keyboard('{ArrowUp}');
      expect(region.querySelector('[data-drop-target]')).not.toBeNull();
      await userEvent.keyboard(' ');

      await waitFor(() =>
        expect(server_.moves).toEqual([expect.objectContaining({ sprintId: active.id })]),
      );
    });

    it('shows the scope after the estimate of an issue changes in the card', async () => {
      const sections = committedSections();
      signedIn({ sections, velocity: null, velocitySprints: 0 });
      const two = (sections[0] as { issues: ReturnType<typeof makeIssue>[] }).issues[1]!;
      const card = makeIssueDetail({ ...two });
      server.use(
        issueDetailIs(card),
        commentsAre([]),
        issueUpdates(card, (request) => {
          Object.assign(card, request);
          Object.assign(two, request);
        }),
      );
      renderWithProviders('/o/acme/p/TKT/issues/TKT-2');
      const panel = await screen.findByRole('dialog');
      await within(panel).findByRole('heading', { level: 2, name: card.title });
      const region = screen.getByRole('region', { name: /Спринт 1/ });
      expect(region).toHaveTextContent('Коммит: 8 SP · Сейчас: 8 SP');

      const estimate = within(panel).getByText('Оценка', { selector: 'dt' })
        .nextElementSibling as HTMLElement;
      await userEvent.click(within(estimate).getByRole('combobox'));
      await userEvent.click(await screen.findByRole('option', { name: '5' }));

      await waitFor(() => expect(region).toHaveTextContent('Коммит: 8 SP · Сейчас: 10 SP (+2)'));
    });
  });

  describe('while the backlog loads', () => {
    function held() {
      let release = () => {};
      const released = new Promise<void>((resolve) => (release = resolve));
      server.use(
        meAs(makeUser()),
        organizationsAre([acme]),
        visitsAccepted(),
        organizationDetailIs(makeOrganizationDetail(acme)),
        projectsAre([tkt]),
        projectDetailIs(tkt, LEAD_ACCESS),
        projectVisitsAccepted(),
        projectMembersAre([]),
        labelsAre([]),
        http.get('*/api/organizations/:orgId/projects/:key/backlog', async () => {
          await released;
          return HttpResponse.json({
            sections: [
              makeSprintSection(makeSprint({ name: 'Спринт 1' })),
              { kind: 'backlog', issues: [] },
            ],
            velocity: null,
            velocitySprints: 0,
          } satisfies BacklogResponse);
        }),
      );
      return () => release();
    }

    it('shows one skeleton of the backlog, and the sprints and their button come with the issues', async () => {
      const release = held();
      renderWithProviders('/o/acme/p/TKT/backlog');

      const skeleton = await screen.findByRole('region', { name: 'Бэклог' });
      expect(skeleton).toHaveAttribute('aria-busy', 'true');
      expect(screen.getAllByRole('region', { name: /Бэклог|Спринт/ })).toEqual([skeleton]);
      expect(screen.queryByRole('button', { name: 'Создать спринт' })).not.toBeInTheDocument();

      release();

      expect(await screen.findByRole('region', { name: /Спринт 1/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Создать спринт' })).toBeInTheDocument();
      const loaded = screen.getByRole('region', { name: 'Бэклог' });
      expect(loaded).toHaveAttribute('aria-busy', 'false');
      // A new element: a kept one would be pushed down by the sections that appear above it.
      expect(loaded).not.toBe(skeleton);
    });

    it('opens the field of a new issue after `N` once the issues have come', async () => {
      const release = held();
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByRole('region', { name: 'Бэклог' });

      await userEvent.keyboard('n');
      expect(screen.queryByRole('textbox', { name: 'Новая задача' })).not.toBeInTheDocument();

      release();

      expect(await screen.findByRole('textbox', { name: 'Новая задача' })).toHaveFocus();
    });
  });
});
