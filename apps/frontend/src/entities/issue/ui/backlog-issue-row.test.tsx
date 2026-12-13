import { render, screen } from '@testing-library/react';
import { makeIssue } from '@/test/issues';
import { BacklogIssueRow } from './backlog-issue-row';

describe('BacklogIssueRow', () => {
  it('shows the type, the key, the title and the estimate', () => {
    render(
      <ol>
        <BacklogIssueRow
          issue={makeIssue({ key: 'TKT-1', type: 'bug', title: 'Падает вход', storyPoints: 5 })}
        />
      </ol>,
    );
    const row = screen.getByRole('listitem');
    expect(row).toHaveTextContent('Bug TKT-1 Падает вход 5');
    expect(screen.getByLabelText('Оценка: 5')).toHaveTextContent('5');
  });

  it('has no estimate badge without an estimate', () => {
    render(
      <ol>
        <BacklogIssueRow issue={makeIssue({ type: 'story', title: 'Онбординг' })} />
      </ol>,
    );
    expect(screen.queryByLabelText(/Оценка/)).not.toBeInTheDocument();
    expect(screen.getByRole('listitem')).toHaveTextContent('Story');
  });
});
