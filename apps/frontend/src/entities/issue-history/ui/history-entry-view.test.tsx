import type { IssueHistoryChange } from '@takt/contracts';
import { render, screen, within } from '@testing-library/react';
import { makeHistoryEntry } from '@/test/history';
import { HistoryEntryView } from './history-entry-view';

const VERA_ID = '5b1d2f3c-7a8e-4b9f-8c1d-2e3f4a5b6c7d';
const EPIC_ID = '9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f';

const updated = (change: IssueHistoryChange) =>
  render(<HistoryEntryView entry={makeHistoryEntry({ kind: 'updated', change })} />);

describe('HistoryEntryView', () => {
  it('shows the author, the time and the text of a created issue', () => {
    render(<HistoryEntryView entry={makeHistoryEntry({ kind: 'created' })} />);
    const item = screen.getByRole('article');
    expect(within(item).getByText('Анна')).toBeInTheDocument();
    expect(within(item).getByRole('time')).toHaveAttribute('datetime', '2026-01-15T10:30:00.000Z');
    expect(within(item).getByText('Задача создана')).toBeInTheDocument();
  });

  it('shows the old and the new priority', () => {
    updated({ field: 'priority', from: 'medium', to: 'high' });
    expect(screen.getByText('Приоритет: Средний → Высокий')).toBeInTheDocument();
  });

  it('shows the assignee that was not set and the new one', () => {
    updated({
      field: 'assignee',
      from: null,
      to: { userId: VERA_ID, name: 'Вера', avatarUrl: null },
    });
    expect(screen.getByText('Исполнитель: Не назначено → Вера')).toBeInTheDocument();
  });

  it('shows an assignee without a name as «Удалённый пользователь»', () => {
    updated({
      field: 'assignee',
      from: { userId: VERA_ID, name: null, avatarUrl: null },
      to: null,
    });
    expect(
      screen.getByText('Исполнитель: Удалённый пользователь → Не назначено'),
    ).toBeInTheDocument();
  });

  it('shows the epic with its key and title', () => {
    updated({
      field: 'epic',
      from: null,
      to: { id: EPIC_ID, key: 'TKT-2', title: 'Онбординг' },
    });
    expect(screen.getByText('Эпик: Без эпика → TKT-2 Онбординг')).toBeInTheDocument();
  });

  it('shows the added and the removed labels', () => {
    const label = (name: string, id: string) => ({ id, name, color: 'red' as const });
    updated({
      field: 'labels',
      added: [label('срочно', '1a2b3c4d-0000-4000-8000-000000000001')],
      removed: [label('backend', '1a2b3c4d-0000-4000-8000-000000000002')],
    });
    expect(screen.getByText('Метки: +срочно −backend')).toBeInTheDocument();
  });

  it('shows the type, the estimate, the status and the title changes', () => {
    updated({ field: 'type', from: 'task', to: 'bug' });
    updated({ field: 'storyPoints', from: null, to: 5 });
    updated({ field: 'status', from: 'todo', to: 'done' });
    updated({ field: 'title', from: 'Старое', to: 'Новое' });
    expect(screen.getByText('Тип: Task → Bug')).toBeInTheDocument();
    expect(screen.getByText('Оценка: Нет оценки → 5')).toBeInTheDocument();
    expect(screen.getByText('Статус: To Do → Done')).toBeInTheDocument();
    expect(screen.getByText('Название: Старое → Новое')).toBeInTheDocument();
  });

  it('shows only the fact for the description and the criteria', () => {
    updated({ field: 'description' });
    updated({ field: 'acceptanceCriteria' });
    expect(screen.getByText('Описание изменено')).toBeInTheDocument();
    expect(screen.getByText('Критерии приёмки изменены')).toBeInTheDocument();
  });

  it('marks an author who left the organization', () => {
    render(
      <HistoryEntryView
        entry={makeHistoryEntry({
          kind: 'created',
          actor: { userId: VERA_ID, name: 'Вера', avatarUrl: null, formerMember: true },
        })}
      />,
    );
    expect(screen.getByText('Вера')).toBeInTheDocument();
    expect(screen.getByText('бывший участник')).toBeInTheDocument();
  });

  it('shows «Удалённый пользователь» when the author deleted the account', () => {
    render(<HistoryEntryView entry={makeHistoryEntry({ kind: 'created', actor: null })} />);
    expect(screen.getByText('Удалённый пользователь')).toBeInTheDocument();
    expect(screen.queryByText('бывший участник')).not.toBeInTheDocument();
  });

  it('shows a block with the reason and the blocking issue in a second line', () => {
    render(
      <HistoryEntryView
        entry={makeHistoryEntry({
          kind: 'blocked',
          blocker: {
            reason: 'Нужны ключи',
            blockingIssue: { id: EPIC_ID, key: 'TKT-5', title: 'Выдать ключи API' },
          },
        })}
      />,
    );
    const item = screen.getByRole('article');
    expect(within(item).getByText('Заблокировано: Нужны ключи')).toBeInTheDocument();
    expect(
      within(item).getByText('Блокирующая задача: TKT-5 Выдать ключи API'),
    ).toBeInTheDocument();
  });

  it('shows a block without a blocking issue with one line only', () => {
    render(
      <HistoryEntryView
        entry={makeHistoryEntry({
          kind: 'blocked',
          blocker: { reason: 'Ждём дизайн', blockingIssue: null },
        })}
      />,
    );
    expect(screen.getByText('Заблокировано: Ждём дизайн')).toBeInTheDocument();
    expect(screen.queryByText(/Блокирующая задача/)).not.toBeInTheDocument();
  });

  it('shows «Блокировка снята» for an unblocked issue', () => {
    render(<HistoryEntryView entry={makeHistoryEntry({ kind: 'unblocked' })} />);
    expect(screen.getByText('Блокировка снята')).toBeInTheDocument();
  });

  it('shows the sprint an issue was added to and removed from, with the author', () => {
    const sprint = { id: EPIC_ID, name: 'Спринт 1' };
    render(
      <>
        <HistoryEntryView
          entry={makeHistoryEntry({
            kind: 'sprintAdded',
            sprint,
            actor: { userId: VERA_ID, name: 'Вера', avatarUrl: null, formerMember: false },
          })}
        />
        <HistoryEntryView entry={makeHistoryEntry({ kind: 'sprintRemoved', sprint })} />
      </>,
    );
    const [added, removed] = screen.getAllByRole('article') as [HTMLElement, HTMLElement];
    expect(within(added).getByText('Вера')).toBeInTheDocument();
    expect(within(added).getByText('Добавлена в «Спринт 1»')).toBeInTheDocument();
    expect(within(removed).getByText('Анна')).toBeInTheDocument();
    expect(within(removed).getByText('Убрана из «Спринт 1»')).toBeInTheDocument();
  });
});
