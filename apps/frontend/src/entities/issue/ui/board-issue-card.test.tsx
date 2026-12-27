import type { BoardIssue } from '@takt/contracts';
import { render, screen } from '@testing-library/react';
import { i18n } from '@/shared/i18n';
import { makeIssue } from '@/test/issues';
import { BoardIssueCard } from './board-issue-card';

function makeBoardIssue(overrides: Partial<BoardIssue> = {}): BoardIssue {
  const { assigneeId: _a, labelIds: _l, ready: _r, ...summary } = makeIssue();
  return { ...summary, assignee: null, labels: [], aging: null, ...overrides };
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
        })}
        labels={<span>frontend</span>}
        avatar={<span role="img" aria-label="Анна" />}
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

describe('BoardIssueCard: aging', () => {
  it.each([
    [3, 'low', 'lucide-hourglass', 'text-warning-text'],
    [4, 'medium', 'lucide-clock-alert', 'bg-warning-soft'],
    [5, 'high', 'lucide-octagon-alert', 'bg-warning'],
    [7, 'high', 'lucide-octagon-alert', 'bg-warning'],
  ] as const)('marks an issue quiet for %i days with the level %s', (days, level, icon, look) => {
    render(<BoardIssueCard issue={makeBoardIssue({ aging: { days, level } })} />);

    const mark = screen.getByText(`Застой ${days} дн.`);
    expect(mark).toHaveAttribute('title', `Рабочих дней без смены статуса: ${days}`);
    expect(mark).toHaveClass(look);
    expect(mark.querySelector(`svg.${icon}`)).toHaveAttribute('aria-hidden', 'true');
    expect(mark.className).not.toMatch(/(^| )(bg|text|border)-destructive/);
  });

  it('shows the aging after the blocked mark', () => {
    render(
      <BoardIssueCard
        issue={makeBoardIssue({
          blocker: { reason: 'Ждём API', blockingIssue: null },
          aging: { days: 4, level: 'medium' },
        })}
      />,
    );

    const blocked = screen.getByText('Заблокировано');
    const stale = screen.getByText('Застой 4 дн.');
    expect(blocked).toHaveAttribute('title', 'Ждём API');
    expect(stale).toHaveAttribute('title', 'Рабочих дней без смены статуса: 4');
    expect(blocked.compareDocumentPosition(stale)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('speaks English', async () => {
    await i18n.changeLanguage('en');
    render(<BoardIssueCard issue={makeBoardIssue({ aging: { days: 3, level: 'low' } })} />);

    expect(screen.getByText('Stale for 3 d')).toHaveAttribute(
      'title',
      'Working days without a status change: 3',
    );
  });

  it('shows no mark without aging', () => {
    render(<BoardIssueCard issue={makeBoardIssue()} />);

    expect(screen.queryByText(/Застой/)).not.toBeInTheDocument();
  });
});
