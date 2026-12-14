import { describe, expect, it } from 'vitest';
import { anIssue } from '../testing/issue.factory.js';
import { BacklogRank } from './backlog-rank.js';
import { IssuePriorities, IssueStatuses, IssueTypes } from './issue-enums.js';
import { IssueTitle } from './issue-title.js';
import {
  EpicCannotBeEstimatedError,
  InvalidIssueTitleError,
  InvalidStoryPointsError,
} from './issues.errors.js';
import { Issue } from './issue.js';
import { StoryPoints } from './story-points.js';

function createIssue(type: IssueTypes, storyPoints: number | null = null): Issue {
  return Issue.create({
    id: 'issue-1',
    organizationId: 'org-1',
    projectId: 'project-1',
    number: 1,
    type,
    title: IssueTitle.of('Настроить CI'),
    storyPoints: storyPoints === null ? null : StoryPoints.of(storyPoints),
    reporterId: 'user-1',
    rank: BacklogRank.first(),
  });
}

describe('Issue', () => {
  it('starts in the backlog status with medium priority', () => {
    const issue = createIssue(IssueTypes.Task, 3);
    expect(issue.status).toBe(IssueStatuses.Backlog);
    expect(issue.priority).toBe(IssuePriorities.Medium);
    expect(issue.storyPoints?.value).toBe(3);
    expect(issue.reporterId).toBe('user-1');
  });

  it.each([IssueTypes.Epic, IssueTypes.Story, IssueTypes.Task, IssueTypes.Bug])(
    'can be created with type %s',
    (type) => {
      expect(createIssue(type).type).toBe(type);
    },
  );

  it('does not accept an estimate for an epic', () => {
    expect(() => createIssue(IssueTypes.Epic, 5)).toThrow(EpicCannotBeEstimatedError);
  });

  it('creates an epic without an estimate', () => {
    expect(createIssue(IssueTypes.Epic).storyPoints).toBeNull();
  });

  it('builds the key from the project key and the number', () => {
    expect(anIssue({ number: 1 }).key('TKT')).toBe('TKT-1');
    expect(anIssue({ number: 12 }).key('WEB')).toBe('WEB-12');
  });
});

describe('Issue rank', () => {
  it('moves to a new rank and keeps every other field', () => {
    const issue = anIssue({ rank: 'i00000', title: 'Настроить CI', storyPoints: 3, number: 7 });
    issue.moveTo(BacklogRank.of('i01000'));
    expect(issue.rank.toString()).toBe('i01000');
    expect(issue.title.value).toBe('Настроить CI');
    expect(issue.storyPoints?.value).toBe(3);
    expect(issue.number).toBe(7);
    expect(issue.status).toBe(IssueStatuses.Backlog);
    expect(issue.priority).toBe(IssuePriorities.Medium);
  });
});

describe('IssueTitle', () => {
  it('trims spaces around the title', () => {
    expect(IssueTitle.of('  Настроить CI  ').value).toBe('Настроить CI');
  });

  it('accepts titles of 1 and 255 characters', () => {
    expect(IssueTitle.of('a').value).toBe('a');
    expect(IssueTitle.of('a'.repeat(255)).value).toHaveLength(255);
  });

  it('rejects an empty title and a title of only spaces', () => {
    expect(() => IssueTitle.of('')).toThrow(InvalidIssueTitleError);
    expect(() => IssueTitle.of('   ')).toThrow(InvalidIssueTitleError);
  });

  it('rejects a title of 256 characters', () => {
    expect(() => IssueTitle.of('a'.repeat(256))).toThrow(InvalidIssueTitleError);
  });
});

describe('StoryPoints', () => {
  it.each([1, 2, 3, 5, 8, 13, 21])('accepts %i from the scale', (value) => {
    expect(StoryPoints.of(value).value).toBe(value);
  });

  it.each([0, 4, 34, 2.5])('rejects %s outside the scale', (value) => {
    expect(() => StoryPoints.of(value)).toThrow(InvalidStoryPointsError);
  });
});
