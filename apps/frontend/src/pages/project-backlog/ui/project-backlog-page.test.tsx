import { commentsAre } from '@/test/comments';
import { screen, waitFor, within } from '@testing-library/react';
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
  issueDetailFails,
  issueDetailIs,
  issueNotFound,
  issueUpdates,
  labelsAre,
  makeIssue,
  makeIssueDetail,
  makeLabel,
} from '@/test/issues';
import { http, HttpResponse } from 'msw';
import {
  makeProject,
  makeProjectMember,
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
});
