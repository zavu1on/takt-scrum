import type { ProjectAccess } from '@takt/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { moveIssue, type IssueCard } from '@/entities/issue';
import { commentsAre } from '@/test/comments';
import {
  deletionFails,
  issueDetailIs,
  issueNotFound,
  issueIsDeleted,
  issueIsMoved,
  labelsAre,
  makeIssue,
  makeIssueDetail,
} from '@/test/issues';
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

const VIEWER_ACCESS: ProjectAccess = {
  role: 'viewer',
  scrumRole: null,
  permissions: ['view', 'comment'],
};

/** Opens the card `TKT-1`. The backlog answers with the rows that `rows.current` holds. */
async function openCard(overrides: Partial<IssueCard> = {}, access: ProjectAccess = LEAD_ACCESS) {
  const card = makeIssueDetail({ key: 'TKT-1', title: 'Падает вход', ...overrides });
  const rows = { current: [makeIssue({ ...card }), makeIssue({ key: 'TKT-2', title: 'Вторая' })] };
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, access),
    projectMembersAre([]),
    labelsAre([]),
    projectVisitsAccepted(),
    http.get('*/api/organizations/:orgId/projects/:key/backlog', () =>
      HttpResponse.json({
        sections: [{ kind: 'backlog', issues: rows.current }],
        velocity: null,
        velocitySprints: 0,
      }),
    ),
    issueDetailIs(card),
    commentsAre([]),
  );
  const { router } = renderWithProviders('/o/acme/p/TKT/issues/TKT-1');
  const panel = await screen.findByRole('dialog');
  await within(panel).findByRole('heading', { level: 2, name: card.title });
  return { panel, router, rows, card };
}

async function openDeleteDialog(panel: HTMLElement) {
  const user = userEvent.setup();
  await user.click(within(panel).getByRole('button', { name: 'Ещё действия' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Удалить задачу' }));
  return { user, dialog: await screen.findByRole('alertdialog') };
}

describe('IssuePanel deletion', () => {
  it('deletes the issue after «Удалить»: closes the panel, goes to the backlog, drops the row and shows a toast', async () => {
    const { panel, router, rows } = await openCard();
    server.use(
      issueIsDeleted(() => {
        rows.current = rows.current.filter((row) => row.key !== 'TKT-1');
      }),
    );
    const { user, dialog } = await openDeleteDialog(panel);
    expect(within(dialog).getByText('Удалить задачу TKT-1?')).toBeInTheDocument();
    expect(within(dialog).getByText('Падает вход')).toBeInTheDocument();
    expect(
      within(dialog).getByText('Задача пропадёт из бэклога. Восстановить её нельзя'),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    expect(await screen.findByText('Задача TKT-1 удалена')).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const list = screen.getByRole('list', { name: 'Бэклог' });
    await waitFor(() => expect(within(list).queryByText('TKT-1')).not.toBeInTheDocument());
    expect(within(list).getByText('TKT-2')).toBeInTheDocument();
  });

  it('focuses the first remaining row once and does not take the focus back when that row is moved', async () => {
    const { panel, rows } = await openCard();
    rows.current = [...rows.current, makeIssue({ key: 'TKT-3', title: 'Третья' })];
    server.use(
      issueIsDeleted(() => {
        rows.current = rows.current.filter((row) => row.key !== 'TKT-1');
      }),
      issueIsMoved((issueId, request) => {
        rows.current = moveIssue(rows.current, issueId, request.afterIssueId);
      }),
    );
    const { user, dialog } = await openDeleteDialog(panel);
    await user.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    const list = await screen.findByRole('list', { name: 'Бэклог' });
    await waitFor(() => expect(within(list).queryByText('TKT-1')).not.toBeInTheDocument());
    // The body text contains «TKT-2» too, so the focus must be on the row itself.
    await waitFor(() => {
      expect(document.activeElement).not.toBe(document.body);
      expect(document.activeElement).toHaveTextContent('TKT-2');
    });

    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');

    await waitFor(() =>
      expect(
        within(list)
          .getAllByRole('listitem')
          .map((row) => /TKT-\d/.exec(row.textContent ?? '')?.[0]),
      ).toEqual(['TKT-3', 'TKT-2']),
    );
    expect(document.activeElement).toHaveTextContent('TKT-2');
  });

  it('keeps the card and the row when «Отмена» is pressed, and sends nothing', async () => {
    const { panel } = await openCard();
    const requests: string[] = [];
    server.use(issueIsDeleted((ref) => requests.push(ref)));
    const { user, dialog } = await openDeleteDialog(panel);

    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(within(screen.getByRole('dialog')).getByRole('heading', { level: 2 })).toHaveTextContent(
      'Падает вход',
    );
    expect(within(screen.getByRole('list', { name: 'Бэклог' })).getByText('TKT-1')).toBeVisible();
    expect(requests).toEqual([]);
  });

  it('has no «Ещё действия» for a Viewer', async () => {
    const { panel } = await openCard({}, VIEWER_ACCESS);
    expect(within(panel).queryByRole('button', { name: 'Ещё действия' })).not.toBeInTheDocument();
  });

  it('warns that the children stay without an epic when the issue is an epic', async () => {
    const { panel } = await openCard({ type: 'epic' });
    const { dialog } = await openDeleteDialog(panel);
    expect(
      within(dialog).getByText('Дочерние задачи останутся в бэклоге без эпика'),
    ).toBeInTheDocument();
  });

  it('has no epic warning for a task', async () => {
    const { panel } = await openCard({ type: 'task' });
    const { dialog } = await openDeleteDialog(panel);
    expect(within(dialog).queryByText(/Дочерние задачи/)).not.toBeInTheDocument();
  });

  it('keeps the dialog open with a message and the row when the server fails', async () => {
    const { panel } = await openCard();
    server.use(deletionFails(500));
    const { user, dialog } = await openDeleteDialog(panel);

    await user.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Не удалось удалить задачу. Попробуйте ещё раз',
    );
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    // The modal dialog hides the backlog from the accessibility tree.
    const list = document.querySelector<HTMLElement>('[aria-label="Бэклог"]');
    expect(within(list!).getByText('TKT-1')).toBeInTheDocument();
  });

  it('shows «Задача не найдена» and drops the row when the issue was already deleted', async () => {
    const { panel, rows } = await openCard();
    server.use(
      deletionFails(404, 'ISSUE_NOT_FOUND'),
      // The other client deleted the issue: the rereads of the card and the backlog show it.
      issueNotFound(),
    );
    const { user, dialog } = await openDeleteDialog(panel);
    rows.current = rows.current.filter((row) => row.key !== 'TKT-1');

    await user.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    expect(await within(screen.getByRole('dialog')).findByText('Задача не найдена')).toBeVisible();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Бэклог' });
    await waitFor(() => expect(within(list).queryByText('TKT-1')).not.toBeInTheDocument());
    expect(panel).toBeInTheDocument();
  });
});
