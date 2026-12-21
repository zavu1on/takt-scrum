import type { BoardIssue } from '@takt/contracts';
import { render, screen } from '@testing-library/react';
import { makeIssue } from '@/test/issues';
import { BoardIssueCard } from './board-issue-card';

function makeBoardIssue(overrides: Partial<BoardIssue> = {}): BoardIssue {
  const { assigneeId: _a, epicId: _e, labelIds: _l, ready: _r, ...summary } = makeIssue();
  return { ...summary, assignee: null, labels: [], ...overrides };
}

describe('BoardIssueCard', () => {
  it('shows the key, title, type, priority, estimate, assignee and label', () => {
    const { container } = render(
      <BoardIssueCard
        issue={makeBoardIssue({
          key: 'TKT-1',
          title: 'Форма входа',
          type: 'story',
          priority: 'high',
          storyPoints: 5,
          assignee: { userId: 'u1', name: 'Анна', avatarUrl: null },
          labels: [{ id: 'l1', name: 'frontend', color: 'blue' }],
        })}
      />,
    );

    expect(screen.getByText('TKT-1')).toBeInTheDocument();
    expect(screen.getByText('Форма входа')).toBeInTheDocument();
    expect(container.querySelector('.text-issue-story')).toBeInTheDocument();
    expect(screen.getByLabelText('Приоритет: Высокий')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Анна' })).toBeInTheDocument();
    expect(screen.getByText('frontend')).toBeInTheDocument();
  });

  it('marks a blocked issue with the reason and shows no estimate or avatar', () => {
    render(
      <BoardIssueCard
        issue={makeBoardIssue({
          key: 'TKT-2',
          type: 'bug',
          blocker: { reason: 'Ждём API', blockingIssue: null },
        })}
      />,
    );

    const mark = screen.getByText('Заблокировано');
    expect(mark).toHaveAttribute('title', 'Ждём API');
    expect(screen.queryByLabelText(/Оценка/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('img').map((img) => img.getAttribute('aria-label'))).toEqual([
      'Приоритет: Средний',
    ]);
  });
});
