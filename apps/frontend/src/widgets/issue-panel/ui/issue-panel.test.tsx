import { commentsAre } from '@/test/comments';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ProjectAccess } from '@takt/contracts';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import { backlogIs, issueDetailIs, makeIssue, makeIssueDetail } from '@/test/issues';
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
const IMPLICIT_VIEWER: ProjectAccess = { role: 'viewer', scrumRole: null, permissions: ['view'] };

async function openCard(card: IssueCard, access: ProjectAccess = LEAD_ACCESS) {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, access),
    projectVisitsAccepted(),
    backlogIs([makeIssue({ key: card.key })]),
    issueDetailIs(card),
    commentsAre([]),
  );
  renderWithProviders(`/o/acme/p/TKT/issues/${card.key}`);
  const panel = await screen.findByRole('dialog');
  await within(panel).findByRole('heading', { level: 2, name: card.title });
  return panel;
}

const value = (panel: HTMLElement, name: string) => {
  const term = within(panel).getByText(name, { selector: 'dt' });
  const description = term.nextElementSibling as HTMLElement;
  return description;
};

describe('IssuePanel', () => {
  it('opens the cheat sheet on «?» and stays open after Esc closes the sheet', async () => {
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' }));
    const focused = document.activeElement;
    await userEvent.keyboard('?');
    expect(await screen.findByRole('dialog', { name: 'Горячие клавиши' })).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('dialog', { name: 'Горячие клавиши' })).not.toBeInTheDocument();
    expect(panel).toBeInTheDocument();
    await waitFor(() => expect(focused).toHaveFocus());
  });

  it('shows a new issue with the default values', async () => {
    const panel = await openCard(
      makeIssueDetail({ key: 'TKT-1', type: 'task', title: 'Настроить CI', storyPoints: 3 }),
    );
    const header = panel.querySelector('header') as HTMLElement;
    expect(header).toHaveTextContent('Task');
    expect(header).toHaveTextContent('TKT-1');
    expect(header).toHaveTextContent('Настроить CI');
    expect(value(panel, 'Статус')).toHaveTextContent('Backlog');
    expect(value(panel, 'Приоритет')).toHaveTextContent('Средний');
    expect(value(panel, 'Оценка')).toHaveTextContent('3');
    expect(value(panel, 'Исполнитель')).toHaveTextContent('Не назначено');
    expect(value(panel, 'Эпик')).toHaveTextContent('Без эпика');
    expect(value(panel, 'Метки')).toHaveTextContent('Нет меток');
    expect(value(panel, 'Автор')).toHaveTextContent('Анна');
    expect(value(panel, 'Спринт')).toHaveTextContent('Не в спринте');
  });

  it('says there is no estimate for an issue without one', async () => {
    const panel = await openCard(
      makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI', storyPoints: null }),
    );
    expect(value(panel, 'Оценка')).toHaveTextContent('Нет оценки');
  });

  it('has no controls on the author and the sprint', async () => {
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' }));
    expect(within(value(panel, 'Автор')).queryByRole('button')).not.toBeInTheDocument();
    expect(within(value(panel, 'Спринт')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows the name of the sprint of the issue without controls', async () => {
    const panel = await openCard(
      makeIssueDetail({
        key: 'TKT-1',
        title: 'Настроить CI',
        sprint: {
          id: '6d2e3f63-7b1b-4b4c-8e72-000000000001',
          number: 1,
          name: 'Релиз 1.0',
          status: 'planned',
        },
      }),
    );
    expect(value(panel, 'Спринт')).toHaveTextContent('Релиз 1.0');
    expect(within(value(panel, 'Спринт')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('names a deleted author', async () => {
    const panel = await openCard(
      makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI', reporter: null }),
    );
    expect(value(panel, 'Автор')).toHaveTextContent('Удалённый пользователь');
  });

  it('shows the epic, the labels and the description as read-only content', async () => {
    const panel = await openCard(
      makeIssueDetail({
        key: 'TKT-3',
        title: 'Вход',
        storyPoints: null,
        epic: { id: '7d2f3a63-7b1c-4b4c-8e72-000000000001', key: 'TKT-2', title: 'Онбординг' },
        labels: [{ id: '8c3e4f74-8c2a-4c5d-9f83-000000000001', name: 'backend', color: 'blue' }],
        description: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Контекст задачи' }] }],
        },
      }),
    );
    expect(value(panel, 'Эпик')).toHaveTextContent('TKT-2 Онбординг');
    expect(value(panel, 'Метки')).toHaveTextContent('backend');
    expect(value(panel, 'Оценка')).toHaveTextContent('Нет оценки');
    expect(within(panel).getByText('Контекст задачи')).toBeInTheDocument();
  });

  it('opens the card to an implicit Viewer in read mode', async () => {
    const panel = await openCard(
      makeIssueDetail({
        key: 'TKT-1',
        title: 'Настроить CI',
        assignee: { userId: '3f1c2a52-6a0e-4a3b-9d61-0a1f6a0f0a22', name: 'Вера', avatarUrl: null },
        acceptanceCriteria: [{ text: 'Есть тесты', done: false }],
      }),
      IMPLICIT_VIEWER,
    );
    expect(value(panel, 'Исполнитель')).toHaveTextContent('Вера');
    expect(within(panel).getByText('Описания нет')).toBeInTheDocument();
    const criterion = within(panel).getByRole('checkbox', { name: 'Есть тесты' });
    expect(criterion).toBeDisabled();
    expect(criterion).not.toBeChecked();
    expect(within(panel).queryByRole('combobox')).not.toBeInTheDocument();
    expect(within(panel).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument();
    expect(within(value(panel, 'Исполнитель')).queryByRole('button')).not.toBeInTheDocument();
  });
});
