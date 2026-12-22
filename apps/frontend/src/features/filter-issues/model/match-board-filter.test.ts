import type { BoardIssue } from '@takt/contracts';
import { describe, expect, it } from 'vitest';
import { makeBoardIssue } from '@/test/issues';
import { matchesBoardFilter } from './match-board-filter';
import { emptyIssueFilter, NONE, type IssueFilter } from './issue-filter';

const keysOf = (issues: BoardIssue[], patch: Partial<IssueFilter>) =>
  issues
    .filter((issue) => matchesBoardFilter(issue, { ...emptyIssueFilter(), ...patch }))
    .map(({ key }) => key);

const assigned = (userId: string) => ({ userId, name: userId, avatarUrl: null });
const label = (id: string) => ({ id, name: id, color: 'blue' as const });

describe('matchesBoardFilter', () => {
  it('joins the chosen assignees and no assignee with or', () => {
    const issues = [
      makeBoardIssue({ key: 'TKT-2', assignee: assigned('anna') }),
      makeBoardIssue({ key: 'TKT-3', assignee: assigned('vera') }),
      makeBoardIssue({ key: 'TKT-4', assignee: null }),
    ];
    expect(keysOf(issues, { assigneeIds: ['vera', NONE] })).toEqual(['TKT-3', 'TKT-4']);
  });

  it('shows the cards of the chosen epic or the cards without an epic', () => {
    const issues = [
      makeBoardIssue({ key: 'TKT-2', epicId: 'onboarding' }),
      makeBoardIssue({ key: 'TKT-3', epicId: null }),
    ];
    expect(keysOf(issues, { epicIds: ['onboarding'] })).toEqual(['TKT-2']);
    expect(keysOf(issues, { epicIds: [NONE] })).toEqual(['TKT-3']);
  });

  it('accepts a card with any of the chosen labels', () => {
    const issues = [
      makeBoardIssue({ key: 'TKT-2', labels: [label('backend')] }),
      makeBoardIssue({ key: 'TKT-3', labels: [label('api'), label('ui')] }),
      makeBoardIssue({ key: 'TKT-4', labels: [] }),
    ];
    expect(keysOf(issues, { labelIds: ['backend', 'api'] })).toEqual(['TKT-2', 'TKT-3']);
  });

  it('joins type and assignee with and', () => {
    const issues = [
      makeBoardIssue({ key: 'TKT-2', type: 'bug', assignee: assigned('vera') }),
      makeBoardIssue({ key: 'TKT-3', type: 'story', assignee: assigned('vera') }),
      makeBoardIssue({ key: 'TKT-4', type: 'bug', assignee: assigned('anna') }),
    ];
    expect(keysOf(issues, { types: ['bug'], assigneeIds: ['vera'] })).toEqual(['TKT-2']);
  });
});
