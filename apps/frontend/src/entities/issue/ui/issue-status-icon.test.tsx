import { render } from '@testing-library/react';
import { i18n } from '@/shared/i18n';
import { IssueStatusIcon } from './issue-status-icon';

describe('issue status and priority labels', () => {
  const t = i18n.getFixedT('ru', 'issue');

  it('names the statuses as the PRD does', () => {
    expect(t('status.backlog')).toBe('Backlog');
    expect(t('status.in_progress')).toBe('In Progress');
  });

  it('names the priorities in Russian', () => {
    expect(t('priority.medium')).toBe('Средний');
    expect(t('priority.high')).toBe('Высокий');
  });
});

describe('IssueStatusIcon', () => {
  it('is decorative and colored by the status token', () => {
    const { container } = render(<IssueStatusIcon status="done" />);

    const icon = container.querySelector('svg');
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(icon).toHaveClass('text-success-text');
  });
});
