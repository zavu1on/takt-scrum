import { render, screen } from '@testing-library/react';
import { makeBoardIssue } from '@/test/issues';
import { BoardCard } from './board-card';

describe('BoardCard', () => {
  it('shows the labels and the avatar of the assignee', () => {
    render(
      <BoardCard
        issue={makeBoardIssue({
          assignee: { userId: 'u1', name: 'Анна', avatarUrl: null },
          labels: [{ id: 'l1', name: 'frontend', color: 'blue' }],
        })}
      />,
    );

    expect(screen.getByRole('img', { name: 'Анна' })).toBeInTheDocument();
    expect(screen.getByText('frontend')).toBeInTheDocument();
  });

  it('shows no avatar without an assignee', () => {
    render(<BoardCard issue={makeBoardIssue()} />);

    expect(screen.getAllByRole('img').map((img) => img.getAttribute('aria-label'))).toEqual([
      'Приоритет: Средний',
    ]);
  });
});
