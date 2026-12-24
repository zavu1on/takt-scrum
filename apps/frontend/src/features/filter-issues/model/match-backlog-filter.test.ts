import { describe, expect, it } from 'vitest';
import { makeIssue } from '@/test/issues';
import { matchesBacklogFilter } from './match-backlog-filter';
import { emptyBacklogFilter, NONE, type BacklogFilter } from './backlog-filter';

const filter = (patch: Partial<BacklogFilter>): BacklogFilter => ({
  ...emptyBacklogFilter(),
  ...patch,
});
const keysOf = (issues: ReturnType<typeof makeIssue>[], patch: Partial<BacklogFilter>) =>
  issues.filter((issue) => matchesBacklogFilter(issue, filter(patch))).map(({ key }) => key);

describe('matchesBacklogFilter', () => {
  it('shows every issue for an empty filter', () => {
    const issues = [makeIssue({ key: 'TKT-1' }), makeIssue({ key: 'TKT-2', type: 'bug' })];
    expect(keysOf(issues, {})).toEqual(['TKT-1', 'TKT-2']);
  });

  it('joins values of one filter with or', () => {
    const issues = [
      makeIssue({ key: 'TKT-1', type: 'bug' }),
      makeIssue({ key: 'TKT-2', type: 'story' }),
      makeIssue({ key: 'TKT-3', type: 'task' }),
    ];
    expect(keysOf(issues, { types: ['bug', 'story'] })).toEqual(['TKT-1', 'TKT-2']);
  });

  it('joins type and priority with and', () => {
    const issues = [
      makeIssue({ key: 'TKT-1', type: 'bug', priority: 'high' }),
      makeIssue({ key: 'TKT-2', type: 'bug', priority: 'low' }),
      makeIssue({ key: 'TKT-3', type: 'story', priority: 'high' }),
    ];
    expect(keysOf(issues, { types: ['bug'], priorities: ['high'] })).toEqual(['TKT-1']);
  });

  it('accepts an issue with any of the chosen labels', () => {
    const [backend, api, ui] = [
      '11111111-1111-4111-8111-111111111111',
      '22222222-2222-4222-8222-222222222222',
      '33333333-3333-4333-8333-333333333333',
    ];
    const issues = [
      makeIssue({ key: 'TKT-1', labelIds: [backend] }),
      makeIssue({ key: 'TKT-2', labelIds: [api, ui] }),
      makeIssue({ key: 'TKT-3', labelIds: [] }),
    ];
    expect(keysOf(issues, { labelIds: [backend, api] })).toEqual(['TKT-1', 'TKT-2']);
  });

  it('accepts no assignee together with a chosen assignee', () => {
    const issues = [
      makeIssue({ key: 'TKT-1', assigneeId: 'vera' }),
      makeIssue({ key: 'TKT-2', assigneeId: 'anna' }),
      makeIssue({ key: 'TKT-3', assigneeId: null }),
    ];
    expect(keysOf(issues, { assigneeIds: [NONE, 'vera'] })).toEqual(['TKT-1', 'TKT-3']);
  });

  it('shows the issues of an epic but not the epic itself', () => {
    const epicId = '44444444-4444-4444-8444-444444444444';
    const issues = [
      makeIssue({ key: 'TKT-1', type: 'epic', id: epicId }),
      makeIssue({ key: 'TKT-2', epicId }),
      makeIssue({ key: 'TKT-3', epicId }),
      makeIssue({ key: 'TKT-4', epicId: null }),
    ];
    expect(keysOf(issues, { epicIds: [epicId] })).toEqual(['TKT-2', 'TKT-3']);
    expect(keysOf(issues, { epicIds: [NONE] })).toEqual(['TKT-1', 'TKT-4']);
  });

  it('shows only ready issues when ready is on', () => {
    const issues = [
      makeIssue({ key: 'TKT-1', ready: true }),
      makeIssue({ key: 'TKT-2', ready: false }),
    ];
    expect(keysOf(issues, { ready: true })).toEqual(['TKT-1']);
    expect(keysOf(issues, { ready: false })).toEqual(['TKT-1', 'TKT-2']);
  });

  it('searches the title without case', () => {
    const issues = [
      makeIssue({ key: 'TKT-1', title: 'Падает вход' }),
      makeIssue({ key: 'TKT-2', title: 'Экспорт отчёта' }),
      makeIssue({ key: 'TKT-3', title: 'Вход через GitHub' }),
    ];
    expect(keysOf(issues, { query: 'ВХОД' })).toEqual(['TKT-1', 'TKT-3']);
  });

  it('searches the key and ignores spaces around the text', () => {
    const issues = Array.from({ length: 12 }, (_, i) => makeIssue({ key: `TKT-${i + 1}` }));
    expect(keysOf(issues, { query: ' tkt-12 ' })).toEqual(['TKT-12']);
  });

  it('does not hide issues for a blank search', () => {
    const issues = [makeIssue({ key: 'TKT-1' }), makeIssue({ key: 'TKT-2' })];
    expect(keysOf(issues, { query: '   ' })).toEqual(['TKT-1', 'TKT-2']);
  });

  it('combines a filter with the search', () => {
    const issues = [
      makeIssue({ key: 'TKT-1', type: 'bug', title: 'Падает вход' }),
      makeIssue({ key: 'TKT-2', type: 'bug', title: 'Падает экспорт' }),
      makeIssue({ key: 'TKT-3', type: 'story', title: 'Вход через GitHub' }),
    ];
    expect(keysOf(issues, { types: ['bug'], query: 'вход' })).toEqual(['TKT-1']);
  });
});
