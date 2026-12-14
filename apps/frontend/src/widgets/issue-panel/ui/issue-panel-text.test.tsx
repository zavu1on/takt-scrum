import { commentsAre } from '@/test/comments';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { IssueSummary, ProjectAccess } from '@takt/contracts';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import {
  backlogIs,
  issueDetailIs,
  issueUpdateFails,
  issueUpdates,
  makeIssue,
  makeIssueDetail,
  type UpdateIssueRequest,
} from '@/test/issues';
import {
  LEAD_ACCESS,
  makeProject,
  projectDetailIs,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';
import type { IssueCard } from '@/entities/issue';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });

const VIEWER_ACCESS: ProjectAccess = { role: 'viewer', scrumRole: null, permissions: ['view'] };

async function openCard(
  card: IssueCard,
  backlog: IssueSummary[] = [card],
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
    backlogIs(backlog),
    issueDetailIs(card),
    commentsAre([]),
  );
  renderWithProviders(`/o/acme/p/TKT/issues/${card.key}`);
  const panel = await screen.findByRole('dialog');
  await within(panel).findByRole('heading', { level: 2, name: card.title });
  return panel;
}

const rowOf = (key: string) =>
  within(screen.getByRole('list', { name: 'Бэклог' }))
    .getByText(key)
    .closest('li') as HTMLElement;

describe('IssuePanel title', () => {
  it('shows the new title in the card and in the row after «Сохранить»', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Старое название' });
    const requests: UpdateIssueRequest[] = [];
    const rows = [makeIssue({ ...card })];
    server.use(
      issueUpdates(card, (request) => {
        requests.push(request);
        Object.assign(card, request);
        Object.assign(rows[0]!, request);
      }),
    );
    const panel = await openCard(card, rows);
    const user = userEvent.setup();

    await user.click(within(panel).getByRole('button', { name: 'Старое название' }));
    const field = within(panel).getByRole('textbox', { name: 'Название' });
    await user.clear(field);
    await user.type(field, 'Настроить CI в GitHub');
    await user.click(within(panel).getByRole('button', { name: 'Сохранить' }));

    expect(
      await within(panel).findByRole('heading', { level: 2, name: 'Настроить CI в GitHub' }),
    ).toBeInTheDocument();
    expect(within(rowOf('TKT-1')).getByText('Настроить CI в GitHub')).toBeInTheDocument();
    expect(requests).toEqual([{ title: 'Настроить CI в GitHub' }]);
    expect(within(panel).queryByRole('textbox', { name: 'Название' })).not.toBeInTheDocument();
  });

  it('shows «Введите название» without a request and keeps the editor open', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Старое название' });
    const requests: UpdateIssueRequest[] = [];
    server.use(issueUpdates(card, (request) => requests.push(request)));
    const panel = await openCard(card);
    const user = userEvent.setup();

    await user.click(within(panel).getByRole('button', { name: 'Старое название' }));
    await user.clear(within(panel).getByRole('textbox', { name: 'Название' }));
    await user.click(within(panel).getByRole('button', { name: 'Сохранить' }));

    expect(await within(panel).findByText('Введите название')).toBeInTheDocument();
    expect(within(panel).getByRole('textbox', { name: 'Название' })).toBeInTheDocument();
    expect(requests).toEqual([]);
  });

  it('refuses a title longer than 255 characters without a request', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Старое название' });
    const requests: UpdateIssueRequest[] = [];
    server.use(issueUpdates(card, (request) => requests.push(request)));
    const panel = await openCard(card);
    const user = userEvent.setup();

    await user.click(within(panel).getByRole('button', { name: 'Старое название' }));
    const field = within(panel).getByRole('textbox', { name: 'Название' });
    await user.clear(field);
    await user.click(field);
    await user.paste('а'.repeat(256));
    await user.click(within(panel).getByRole('button', { name: 'Сохранить' }));

    expect(await within(panel).findByText('Название не длиннее 255 символов')).toBeInTheDocument();
    expect(requests).toEqual([]);
  });

  it('brings the old title back on «Отмена»', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Старое название' });
    const panel = await openCard(card);
    const user = userEvent.setup();

    await user.click(within(panel).getByRole('button', { name: 'Старое название' }));
    await user.type(within(panel).getByRole('textbox', { name: 'Название' }), ' новое');
    await user.click(within(panel).getByRole('button', { name: 'Отмена' }));

    expect(
      within(panel).getByRole('heading', { level: 2, name: 'Старое название' }),
    ).toBeInTheDocument();
    expect(within(panel).queryByRole('textbox', { name: 'Название' })).not.toBeInTheDocument();
  });

  it('cancels the editor on Esc and keeps the panel open', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Старое название' });
    const panel = await openCard(card);
    const user = userEvent.setup();

    await user.click(within(panel).getByRole('button', { name: 'Старое название' }));
    await user.type(within(panel).getByRole('textbox', { name: 'Название' }), ' новое{Escape}');

    expect(within(panel).queryByRole('textbox', { name: 'Название' })).not.toBeInTheDocument();
    expect(
      within(panel).getByRole('heading', { level: 2, name: 'Старое название' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('opens the editor on Enter and saves on Ctrl+Enter', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Старое название' });
    const requests: UpdateIssueRequest[] = [];
    server.use(issueUpdates(card, (request) => requests.push(request)));
    const panel = await openCard(card);
    const user = userEvent.setup();

    within(panel).getByRole('button', { name: 'Старое название' }).focus();
    await user.keyboard('{Enter}');
    await user.type(
      within(panel).getByRole('textbox', { name: 'Название' }),
      ' 2{Control>}{Enter}{/Control}',
    );

    await waitFor(() => expect(requests).toEqual([{ title: 'Старое название 2' }]));
    await waitFor(() =>
      expect(within(panel).queryByRole('textbox', { name: 'Название' })).not.toBeInTheDocument(),
    );
  });

  it('keeps the editor open with the typed text when the save fails', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Старое название' });
    server.use(issueUpdateFails(500));
    const panel = await openCard(card);
    const user = userEvent.setup();

    await user.click(within(panel).getByRole('button', { name: 'Старое название' }));
    await user.type(within(panel).getByRole('textbox', { name: 'Название' }), ' новое');
    await user.click(within(panel).getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Не удалось сохранить')).toBeInTheDocument();
    expect(within(panel).getByRole('textbox', { name: 'Название' })).toHaveValue(
      'Старое название новое',
    );
  });
});

const doc = (...content: object[]) =>
  ({ type: 'doc', content }) as NonNullable<IssueCard['description']>;
const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

describe('IssuePanel description', () => {
  it('sends a document with a heading, a list and a checklist and shows it after «Сохранить»', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' });
    const requests: UpdateIssueRequest[] = [];
    server.use(issueUpdates(card, (request) => requests.push(request)));
    const panel = await openCard(card);
    const user = userEvent.setup();

    await user.click(within(panel).getByRole('button', { name: 'Добавьте описание' }));
    await user.click(within(panel).getByRole('textbox', { name: 'Описание' }));
    // The comment form has a toolbar of its own, so the buttons are searched in the description editor.
    const editor = within(
      within(panel).getByRole('textbox', { name: 'Описание' }).closest('form') as HTMLElement,
    );
    await user.keyboard('Контекст');
    await user.click(editor.getByRole('button', { name: 'Заголовок' }));
    await user.keyboard('{Enter}');
    await user.click(editor.getByRole('button', { name: 'Маркированный список' }));
    await user.keyboard('Первый{Enter}Второй{Enter}{Enter}');
    await user.click(editor.getByRole('button', { name: 'Чек-лист' }));
    await user.keyboard('Проверить логи');
    await user.click(within(panel).getByRole('button', { name: 'Сохранить' }));

    expect(await within(panel).findByRole('heading', { name: 'Контекст' })).toBeInTheDocument();
    expect(within(panel).getAllByRole('listitem')).toHaveLength(3);
    expect(within(panel).getByText('Проверить логи')).toBeInTheDocument();
    const types = (requests[0]?.description?.content ?? []).map((node) => node.type);
    expect(types.slice(0, 3)).toEqual(['heading', 'bulletList', 'taskList']);
    expect(within(panel).queryByRole('textbox', { name: 'Описание' })).not.toBeInTheDocument();
  });

  it('keeps the old text and sends nothing on «Отмена»', async () => {
    const card = makeIssueDetail({
      key: 'TKT-1',
      title: 'Настроить CI',
      description: doc(paragraph('Старый текст')),
    });
    const requests: UpdateIssueRequest[] = [];
    server.use(issueUpdates(card, (request) => requests.push(request)));
    const panel = await openCard(card);
    const user = userEvent.setup();

    await user.click(within(panel).getByText('Старый текст'));
    await user.type(within(panel).getByRole('textbox', { name: 'Описание' }), ' и ещё');
    await user.click(within(panel).getByRole('button', { name: 'Отмена' }));

    expect(within(panel).getByText('Старый текст')).toBeInTheDocument();
    expect(within(panel).queryByText(/и ещё/)).not.toBeInTheDocument();
    expect(requests).toEqual([]);
  });

  it('sends null after the text is cleared', async () => {
    const card = makeIssueDetail({
      key: 'TKT-1',
      title: 'Настроить CI',
      description: doc(paragraph('Старый текст')),
    });
    const requests: UpdateIssueRequest[] = [];
    server.use(issueUpdates(card, (request) => requests.push(request)));
    const panel = await openCard(card);
    const user = userEvent.setup();

    await user.click(within(panel).getByText('Старый текст'));
    await user.click(within(panel).getByRole('textbox', { name: 'Описание' }));
    await user.keyboard('{Control>}a{/Control}{Backspace}');
    await user.click(within(panel).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(requests).toEqual([{ description: null }]));
    expect(await within(panel).findByText('Добавьте описание')).toBeInTheDocument();
  });

  it('cancels the editor on Esc and keeps the panel open', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' });
    const panel = await openCard(card);
    const user = userEvent.setup();

    await user.click(within(panel).getByRole('button', { name: 'Добавьте описание' }));
    await user.click(within(panel).getByRole('textbox', { name: 'Описание' }));
    await user.keyboard('Черновик{Escape}');

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(panel).queryByRole('textbox', { name: 'Описание' })).not.toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Добавьте описание' })).toBeInTheDocument();
  });
});

const item = (text: string, done = false) => ({ text, done });

describe('IssuePanel acceptance criteria', () => {
  it('sends the whole list in order with the mark and shows it', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' });
    const requests: UpdateIssueRequest[] = [];
    server.use(
      issueUpdates(card, (request) => {
        requests.push(request);
        Object.assign(card, request);
      }),
    );
    const panel = await openCard(card);
    const user = userEvent.setup();

    const field = within(panel).getByRole('textbox', { name: 'Добавить критерий' });
    await user.type(field, 'Сборка зелёная{Enter}');
    await waitFor(() => expect(field).toHaveValue(''));
    await user.type(field, 'Есть тесты{Enter}');
    expect(field).toHaveFocus();
    await user.click(await within(panel).findByRole('checkbox', { name: 'Сборка зелёная' }));

    await waitFor(() =>
      expect(requests.at(-1)).toEqual({
        acceptanceCriteria: [item('Сборка зелёная', true), item('Есть тесты')],
      }),
    );
    const boxes = within(panel).getAllByRole('checkbox');
    expect(boxes.map((box) => box.getAttribute('aria-label'))).toEqual([
      'Сборка зелёная',
      'Есть тесты',
    ]);
    expect(boxes[0]).toBeChecked();
    expect(boxes[1]).not.toBeChecked();
  });

  it('removes a criterion and keeps the rest', async () => {
    const card = makeIssueDetail({
      key: 'TKT-1',
      title: 'Настроить CI',
      acceptanceCriteria: [item('Сборка зелёная'), item('Есть тесты')],
    });
    const requests: UpdateIssueRequest[] = [];
    server.use(issueUpdates(card, (request) => requests.push(request)));
    const panel = await openCard(card);
    const user = userEvent.setup();

    const row = within(panel).getByRole('checkbox', { name: 'Сборка зелёная' }).closest('li')!;
    await user.click(within(row).getByRole('button', { name: 'Удалить критерий' }));

    expect(
      within(panel).queryByRole('checkbox', { name: 'Сборка зелёная' }),
    ).not.toBeInTheDocument();
    expect(within(panel).getByRole('checkbox', { name: 'Есть тесты' })).toBeInTheDocument();
    await waitFor(() => expect(requests).toEqual([{ acceptanceCriteria: [item('Есть тесты')] }]));
  });

  it('adds nothing and sends nothing for an empty field', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' });
    const requests: UpdateIssueRequest[] = [];
    server.use(issueUpdates(card, (request) => requests.push(request)));
    const panel = await openCard(card);
    const user = userEvent.setup();

    await user.type(within(panel).getByRole('textbox', { name: 'Добавить критерий' }), '{Enter}');
    await user.type(
      within(panel).getByRole('textbox', { name: 'Добавить критерий' }),
      '   {Enter}',
    );

    expect(within(panel).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(requests).toEqual([]);
  });

  it('says there are no criteria for an empty list', async () => {
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' }));
    expect(within(panel).getByText('Критериев нет')).toBeInTheDocument();
  });

  it('puts the mark back and tells about the failure when the server answers 500', async () => {
    const card = makeIssueDetail({
      key: 'TKT-1',
      title: 'Настроить CI',
      acceptanceCriteria: [item('Сборка зелёная')],
    });
    server.use(issueUpdateFails(500));
    const panel = await openCard(card);
    const user = userEvent.setup();

    await user.click(within(panel).getByRole('checkbox', { name: 'Сборка зелёная' }));

    expect(await screen.findByText('Не удалось сохранить')).toBeInTheDocument();
    await waitFor(() =>
      expect(within(panel).getByRole('checkbox', { name: 'Сборка зелёная' })).not.toBeChecked(),
    );
  });

  it('changes the text of a criterion in an inline editor', async () => {
    const card = makeIssueDetail({
      key: 'TKT-1',
      title: 'Настроить CI',
      acceptanceCriteria: [item('Сборка зелёная', true), item('Есть тесты')],
    });
    const requests: UpdateIssueRequest[] = [];
    server.use(issueUpdates(card, (request) => requests.push(request)));
    const panel = await openCard(card);
    const user = userEvent.setup();

    await user.click(within(panel).getByRole('button', { name: 'Есть тесты' }));
    const field = within(panel).getByRole('textbox', { name: 'Текст критерия' });
    await user.clear(field);
    await user.type(field, 'Есть юнит-тесты');
    await user.click(within(panel).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(requests).toEqual([
        { acceptanceCriteria: [item('Сборка зелёная', true), item('Есть юнит-тесты')] },
      ]),
    );
  });

  it('leaves a viewer with a read-only list', async () => {
    const card = makeIssueDetail({
      key: 'TKT-1',
      title: 'Настроить CI',
      acceptanceCriteria: [item('Сборка зелёная')],
    });
    const panel = await openCard(card, [card], VIEWER_ACCESS);

    expect(within(panel).getByRole('checkbox', { name: 'Сборка зелёная' })).toBeDisabled();
    expect(
      within(panel).queryByRole('textbox', { name: 'Добавить критерий' }),
    ).not.toBeInTheDocument();
    expect(
      within(panel).queryByRole('button', { name: 'Удалить критерий' }),
    ).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument();
  });
});
