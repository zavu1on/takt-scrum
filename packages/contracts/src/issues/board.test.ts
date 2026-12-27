import { describe, expect, it } from 'vitest';
import {
  BOARD_STATUSES,
  boardIssueSchema,
  boardResponseSchema,
  moveIssueOnBoardRequestSchema,
} from './board.js';
import { ISSUE_ERROR_CODES } from './issues.js';

const issue = {
  id: '3f2b8c1e-5d4a-4e6b-8a7c-1d2e3f4a5b6c',
  key: 'TAKT-1',
  number: 1,
  type: 'task',
  title: 'Login',
  status: 'todo',
  priority: 'medium',
  storyPoints: 3,
  blocker: null,
  epicId: '6f2b8c1e-5d4a-4e6b-8a7c-1d2e3f4a5b6c',
  aging: null,
  assignee: { userId: 'u1', name: 'Vera', avatarUrl: null },
  labels: [{ id: '4f2b8c1e-5d4a-4e6b-8a7c-1d2e3f4a5b6c', name: 'ui', color: 'blue' }],
};

const sprint = {
  id: '5f2b8c1e-5d4a-4e6b-8a7c-1d2e3f4a5b6c',
  number: 1,
  name: 'Sprint 1',
  status: 'active',
  goal: 'Ship login',
  committedPoints: 3,
  startDate: '2026-12-14',
  endDate: '2026-12-28',
};

describe('boardResponseSchema', () => {
  it('accepts a board with an active sprint', () => {
    const emptyIssue = { ...issue, assignee: null, storyPoints: null, labels: [] };
    const result = boardResponseSchema.safeParse({ sprint, issues: [issue, emptyIssue] });
    expect(result.success).toBe(true);
  });

  it('accepts a project without sprints', () => {
    expect(boardResponseSchema.safeParse({ sprint: null, issues: [] }).success).toBe(true);
  });

  it('rejects a response without sprint key', () => {
    expect(boardResponseSchema.safeParse({ issues: [] }).success).toBe(false);
  });
});

describe('boardIssueSchema', () => {
  it('keeps the epic of an issue', () => {
    const epicId = '6f2b8c1e-5d4a-4e6b-8a7c-1d2e3f4a5b6c';
    const result = boardIssueSchema.safeParse({ ...issue, epicId });
    expect(result.data?.epicId).toBe('6f2b8c1e-5d4a-4e6b-8a7c-1d2e3f4a5b6c');
  });

  it('accepts an issue without an epic', () => {
    const result = boardIssueSchema.safeParse({ ...issue, epicId: null });
    expect(result.data?.epicId).toBeNull();
  });

  it('rejects an issue without epicId', () => {
    const { epicId: _epicId, ...rest } = issue;
    expect(boardIssueSchema.safeParse(rest).success).toBe(false);
  });

  it('rejects an epicId that is not a UUID', () => {
    expect(boardIssueSchema.safeParse({ ...issue, epicId: 'TAKT-8' }).success).toBe(false);
  });

  it('rejects an issue without assignee', () => {
    const { assignee: _assignee, ...rest } = issue;
    expect(boardIssueSchema.safeParse(rest).success).toBe(false);
  });

  it('rejects an issue without labels', () => {
    const { labels: _labels, ...rest } = issue;
    expect(boardIssueSchema.safeParse(rest).success).toBe(false);
  });

  it.each([
    { days: 3, level: 'low' },
    { days: 4, level: 'medium' },
    { days: 5, level: 'high' },
  ])('keeps an aging of $days days at level $level', (aging) => {
    const result = boardIssueSchema.safeParse({ ...issue, aging });
    expect(result.data?.aging).toEqual(aging);
  });

  it('rejects an issue without aging', () => {
    const { aging: _aging, ...rest } = issue;
    expect(boardIssueSchema.safeParse(rest).success).toBe(false);
  });

  it('rejects an aging of zero days', () => {
    const aging = { days: 0, level: 'low' };
    expect(boardIssueSchema.safeParse({ ...issue, aging }).success).toBe(false);
  });

  it('rejects a fractional number of days', () => {
    const aging = { days: 3.5, level: 'low' };
    expect(boardIssueSchema.safeParse({ ...issue, aging }).success).toBe(false);
  });

  it('rejects an unknown aging level', () => {
    const aging = { days: 3, level: 'critical' };
    expect(boardIssueSchema.safeParse({ ...issue, aging }).success).toBe(false);
  });

  it('accepts an issue that is not stale', () => {
    const result = boardIssueSchema.safeParse({ ...issue, aging: null });
    expect(result.data?.aging).toBeNull();
  });
});

describe('moveIssueOnBoardRequestSchema', () => {
  it.each(['todo', 'in_progress', 'review', 'done'])('accepts status %s', (status) => {
    expect(moveIssueOnBoardRequestSchema.safeParse({ status }).success).toBe(true);
  });

  it.each(['backlog', 'closed'])('rejects status %s', (status) => {
    expect(moveIssueOnBoardRequestSchema.safeParse({ status }).success).toBe(false);
  });

  it('rejects a body without status', () => {
    expect(moveIssueOnBoardRequestSchema.safeParse({}).success).toBe(false);
  });

  it('rejects an extra field', () => {
    const body = { status: 'done', sprintId: 'x' };
    expect(moveIssueOnBoardRequestSchema.safeParse(body).success).toBe(false);
  });

  it('lists the four board columns in order', () => {
    expect(BOARD_STATUSES).toEqual(['todo', 'in_progress', 'review', 'done']);
  });
});

describe('board error codes', () => {
  it('contains ISSUE_NOT_ON_BOARD', () => {
    expect(ISSUE_ERROR_CODES).toContain('ISSUE_NOT_ON_BOARD');
  });
});
