import type { ProjectAccess, ProjectMemberResponse } from '@takt/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { JSONContent } from '@tiptap/react';
import type { IssueComment } from '@/entities/comment';
import type { IssueCard } from '@/entities/issue';
import {
  authorOf,
  commentDeletionFails,
  commentIsCreated,
  commentIsDeleted,
  commentIsEdited,
  commentsAre,
  commentsFail,
  makeComment,
  textDoc,
} from '@/test/comments';
import { issueDetailIs, makeIssue, makeIssueDetail, backlogIs } from '@/test/issues';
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
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });

const ANNA_ID = '3f1c2a52-6a0e-4a3b-9d61-0a1f6a0f0a11';
const VERA_ID = '5b1d2f3c-7a8e-4b9f-8c1d-2e3f4a5b6c7d';
const anna = authorOf('Анна', ANNA_ID);
const vera = authorOf('Вера', VERA_ID);

/** The access of an implicit Viewer: read and comment only. */
const VIEWER_ACCESS: ProjectAccess = {
  role: 'viewer',
  scrumRole: null,
  permissions: ['view', 'comment'],
};

interface OpenOptions {
  comments?: IssueComment[];
  access?: ProjectAccess;
  members?: ProjectMemberResponse[];
  /** More handlers, which win over the defaults. */
  handlers?: Parameters<typeof server.use>;
}

async function openCard(card: IssueCard, options: OpenOptions = {}) {
  server.use(
    ...(options.handlers ?? []),
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, options.access ?? LEAD_ACCESS),
    projectMembersAre(options.members ?? []),
    projectVisitsAccepted(),
    backlogIs([makeIssue({ ...card })]),
    issueDetailIs(card),
    commentsAre(options.comments ?? []),
  );
  renderWithProviders(`/o/acme/p/TKT/issues/${card.key}`);
  const panel = await screen.findByRole('dialog');
  await within(panel).findByRole('heading', { level: 2, name: card.title });
  return panel;
}

describe('IssuePanel comments tab', () => {
  it('lists the comments from the oldest, with the count in the tab, the bold text and the mark «изменён»', async () => {
    const bold: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Проверить ' },
            { type: 'text', text: 'логи', marks: [{ type: 'bold' }] },
          ],
        },
      ],
    };
    const comments = [
      makeComment({ author: anna, body: bold }),
      makeComment({ author: vera, body: textDoc('Готово'), editedAt: '2026-01-10T10:00:00.000Z' }),
    ];
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1' }), { comments });

    expect(await within(panel).findByRole('tab', { name: 'Комментарии 2' })).toBeInTheDocument();
    const items = within(panel).getAllByRole('article');
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText('Анна')).toBeInTheDocument();
    expect(within(items[0]!).getByText('логи').tagName).toBe('STRONG');
    expect(within(items[0]!).queryByText('изменён')).not.toBeInTheDocument();
    expect(within(items[1]!).getByText('Вера')).toBeInTheDocument();
    expect(within(items[1]!).getByText('изменён')).toBeInTheDocument();
  });

  it('shows «Комментариев пока нет» for an issue without comments', async () => {
    const panel = await openCard(makeIssueDetail({ key: 'TKT-2' }));
    expect(await within(panel).findByText('Комментариев пока нет')).toBeInTheDocument();
    expect(within(panel).getByRole('tab', { name: 'Комментарии 0' })).toBeInTheDocument();
  });

  it('marks a former member and names a deleted account', async () => {
    const comments = [
      makeComment({ author: authorOf('Вера', VERA_ID, true) }),
      makeComment({ author: null }),
    ];
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1' }), { comments });
    const items = await within(panel).findAllByRole('article');
    expect(within(items[0]!).getByText('Вера')).toBeInTheDocument();
    expect(within(items[0]!).getByText('бывший участник')).toBeInTheDocument();
    expect(within(items[1]!).getByText('Удалённый пользователь')).toBeInTheDocument();
  });

  it('shows no number in the tab while the comments load, and an error with a retry when they fail', async () => {
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1' }), {
      handlers: [commentsFail()],
    });
    expect(await within(panel).findByText('Не удалось загрузить комментарии')).toBeInTheDocument();
    expect(within(panel).getByRole('tab', { name: 'Комментарии' })).toBeInTheDocument();
    const user = userEvent.setup();
    server.use(commentsAre([makeComment({ author: anna })]));
    await user.click(within(panel).getByRole('button', { name: 'Повторить' }));
    await waitFor(() =>
      expect(within(panel).getByRole('tab', { name: 'Комментарии 1' })).toBeInTheDocument(),
    );
  });
});

describe('IssuePanel add comment', () => {
  it('lets a Viewer send a comment with Ctrl+Enter, and the comment joins the list and the count', async () => {
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1' }), {
      access: VIEWER_ACCESS,
      comments: [makeComment({ author: vera, body: textDoc('Первый') })],
      handlers: [commentIsCreated(anna)],
    });
    const user = userEvent.setup();

    await user.click(await within(panel).findByRole('textbox', { name: 'Комментарий' }));
    await user.keyboard('Мой комментарий{Control>}{Enter}{/Control}');

    await waitFor(() => expect(within(panel).getAllByRole('article')).toHaveLength(2));
    const items = within(panel).getAllByRole('article');
    expect(within(items[1]!).getByText('Мой комментарий')).toBeInTheDocument();
    expect(within(panel).getByRole('tab', { name: 'Комментарии 2' })).toBeInTheDocument();
  });

  it('shows no form to a user without the right to comment', async () => {
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1' }), {
      access: { role: 'viewer', scrumRole: null, permissions: ['view'] },
    });
    await within(panel).findByText('Комментариев пока нет');
    expect(within(panel).queryByRole('textbox', { name: 'Комментарий' })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Отправить' })).not.toBeInTheDocument();
  });
});

describe('IssuePanel mentions', () => {
  const members = [
    makeProjectMember({ userId: ANNA_ID, name: 'Анна', role: 'lead' }),
    makeProjectMember({ userId: VERA_ID, name: 'Вера', role: 'member' }),
    makeProjectMember({
      userId: '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f',
      name: 'Дина',
      role: 'viewer',
    }),
  ];

  it('offers every explicit member of the project, and not the Owner who is outside of it', async () => {
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1' }), { members });
    const user = userEvent.setup();

    await user.click(await within(panel).findByRole('textbox', { name: 'Комментарий' }));
    await user.keyboard('@');

    const list = await screen.findByRole('listbox');
    await waitFor(() => expect(within(list).getAllByRole('option')).toHaveLength(3));
    for (const name of ['Анна', 'Вера', 'Дина'])
      expect(within(list).getByRole('option', { name })).toBeInTheDocument();
    expect(within(list).queryByRole('option', { name: 'Борис' })).not.toBeInTheDocument();
  });

  it('inserts «@Вера» on Enter, and the sent comment shows it as a chip', async () => {
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1' }), {
      members,
      handlers: [commentIsCreated(anna)],
    });
    const user = userEvent.setup();
    const editor = await within(panel).findByRole('textbox', { name: 'Комментарий' });

    await user.click(editor);
    await user.keyboard('@');
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(3));
    await user.keyboard('Ве');
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1));
    await user.keyboard('{Enter}');
    expect(await within(editor).findByText('@Вера')).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Отправить' }));

    const item = await within(panel).findByRole('article');
    expect(within(item).getByText('@Вера')).toHaveAttribute('data-type', 'mention');
  });

  it('closes only the list on Esc, and the card and the text stay', async () => {
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1' }), { members });
    const user = userEvent.setup();
    const editor = await within(panel).findByRole('textbox', { name: 'Комментарий' });

    await user.click(editor);
    await user.keyboard('@Ве');
    await screen.findByRole('listbox');
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(editor).toHaveTextContent('@Ве');
  });

  it('closes the card on the second Esc, after the first one closed the list', async () => {
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1' }), { members });
    const user = userEvent.setup();
    const editor = await within(panel).findByRole('textbox', { name: 'Комментарий' });

    await user.click(editor);
    await user.keyboard('@Ве');
    await screen.findByRole('listbox');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('closes the list on a click outside the editor, so the next Esc closes the card', async () => {
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1' }), { members });
    const user = userEvent.setup();
    const editor = await within(panel).findByRole('textbox', { name: 'Комментарий' });

    await user.click(editor);
    await user.keyboard('@Ве');
    await screen.findByRole('listbox');
    await user.click(within(panel).getByRole('heading', { level: 2 }));
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('does not close the card when a member is chosen with a click', async () => {
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1' }), { members });
    const user = userEvent.setup();
    const editor = await within(panel).findByRole('textbox', { name: 'Комментарий' });

    await user.click(editor);
    await user.keyboard('@');
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(3));
    await user.click(screen.getByRole('option', { name: 'Дина' }));

    expect(await within(editor).findByText('@Дина')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('IssuePanel own comments', () => {
  it('shows «Изменить» and «Удалить» only on the comments of the current user', async () => {
    const comments = [
      makeComment({ author: vera, body: textDoc('Чужой') }),
      makeComment({ author: anna, body: textDoc('Свой') }),
      makeComment({ author: null, body: textDoc('Без автора') }),
    ];
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1' }), { comments });
    const items = await within(panel).findAllByRole('article');

    expect(within(items[0]!).queryByRole('button', { name: 'Изменить' })).not.toBeInTheDocument();
    expect(within(items[0]!).queryByRole('button', { name: 'Удалить' })).not.toBeInTheDocument();
    expect(within(items[1]!).getByRole('button', { name: 'Изменить' })).toBeInTheDocument();
    expect(within(items[1]!).getByRole('button', { name: 'Удалить' })).toBeInTheDocument();
    expect(within(items[2]!).queryByRole('button', { name: 'Изменить' })).not.toBeInTheDocument();
  });

  it('edits an own comment: the new text and the mark «изменён» appear after «Сохранить»', async () => {
    const comments = [makeComment({ author: anna, body: textDoc('Проверить логи') })];
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1' }), {
      comments,
      handlers: [commentIsEdited(comments)],
    });
    const user = userEvent.setup();

    await user.click(await within(panel).findByRole('button', { name: 'Изменить' }));
    const editor = await within(panel).findByRole('textbox', { name: 'Изменить комментарий' });
    await waitFor(() => expect(editor).toHaveFocus());
    await user.keyboard('{Control>}a{/Control}Проверила логи');
    await user.click(within(panel).getByRole('button', { name: 'Сохранить' }));

    const item = await within(panel).findByRole('article');
    await waitFor(() => expect(within(item).getByText('Проверила логи')).toBeInTheDocument());
    expect(within(item).getByText('изменён')).toBeInTheDocument();
    expect(
      within(panel).queryByRole('textbox', { name: 'Изменить комментарий' }),
    ).not.toBeInTheDocument();
  });

  it('cancels the edit on Esc: the old text stays, there is no request and the card stays open', async () => {
    const comments = [makeComment({ author: anna, body: textDoc('Проверить логи') })];
    const edits: unknown[] = [];
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1' }), {
      comments,
      handlers: [commentIsEdited(comments, (body) => edits.push(body))],
    });
    const user = userEvent.setup();

    await user.click(await within(panel).findByRole('button', { name: 'Изменить' }));
    const editor = await within(panel).findByRole('textbox', { name: 'Изменить комментарий' });
    await waitFor(() => expect(editor).toHaveFocus());
    await user.keyboard('лишнее{Escape}');

    await waitFor(() =>
      expect(
        within(panel).queryByRole('textbox', { name: 'Изменить комментарий' }),
      ).not.toBeInTheDocument(),
    );
    expect(within(panel).getByText('Проверить логи')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(edits).toHaveLength(0);
  });
});

describe('IssuePanel delete comment', () => {
  async function confirmDelete(panel: HTMLElement, user: ReturnType<typeof userEvent.setup>) {
    await user.click(within(panel).getByRole('button', { name: 'Удалить' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Удалить комментарий?' });
    await user.click(within(dialog).getByRole('button', { name: 'Удалить' }));
  }

  it('removes the comment and lowers the number in the tab after the confirmation', async () => {
    const comments = [
      makeComment({ author: vera }),
      makeComment({ author: anna, body: textDoc('Мой') }),
    ];
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1' }), {
      comments,
      handlers: [commentIsDeleted()],
    });
    const user = userEvent.setup();
    await within(panel).findByRole('tab', { name: 'Комментарии 2' });

    await confirmDelete(panel, user);

    await waitFor(() => expect(within(panel).getAllByRole('article')).toHaveLength(1));
    expect(within(panel).queryByText('Мой')).not.toBeInTheDocument();
    expect(within(panel).getByRole('tab', { name: 'Комментарии 1' })).toBeInTheDocument();
  });

  it('keeps the comment and shows «Не удалось удалить комментарий» when the server fails', async () => {
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1' }), {
      comments: [makeComment({ author: anna, body: textDoc('Мой') })],
      handlers: [commentDeletionFails(500)],
    });
    const user = userEvent.setup();
    await within(panel).findByText('Мой');

    await confirmDelete(panel, user);

    expect(await screen.findByText('Не удалось удалить комментарий')).toBeInTheDocument();
    expect(within(panel).getByText('Мой')).toBeInTheDocument();
    expect(within(panel).getByRole('tab', { name: 'Комментарии 1' })).toBeInTheDocument();
  });

  it('closes only the confirmation on Esc and leaves the card open', async () => {
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1' }), {
      comments: [makeComment({ author: anna, body: textDoc('Мой') })],
    });
    const user = userEvent.setup();
    await user.click(await within(panel).findByRole('button', { name: 'Удалить' }));
    await screen.findByRole('alertdialog');

    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
