import { beforeEach, describe, expect, it } from 'vitest';
import { FakeBacklogSprints } from '../../testing/fake-backlog-sprints.js';
import { InMemoryMyIssuesQuery } from '../../testing/in-memory-my-issues.query.js';
import { InMemoryVisibleProjects } from '../../testing/in-memory-visible-projects.js';
import { IssuePriorities, IssueStatuses, IssueTypes } from '../../domain/issue-enums.js';
import type { MyIssueView } from '../ports/my-issues.query.js';
import { ListMyIssuesUseCase } from './list-my-issues.use-case.js';

const ANNA = { organizationId: 'acme', membershipId: 'anna-membership', userId: 'anna' };

describe('ListMyIssuesUseCase', () => {
  let query: InMemoryMyIssuesQuery;
  let projects: InMemoryVisibleProjects;
  let sprints: FakeBacklogSprints;
  let useCase: ListMyIssuesUseCase;

  beforeEach(() => {
    query = new InMemoryMyIssuesQuery();
    projects = new InMemoryVisibleProjects();
    sprints = new FakeBacklogSprints();
    useCase = new ListMyIssuesUseCase(query, projects, sprints);
    projects.setList(ANNA.organizationId, ANNA.membershipId, [
      { id: 'tkt', key: 'TKT', name: 'Takt' },
      { id: 'web', key: 'WEB', name: 'Web' },
    ]);
  });

  /** Stores an open issue of Anna; `id` is the issue key of the scenario. */
  const anIssue = (id: string, fields: Partial<MyIssueView> = {}) =>
    query.add(ANNA.organizationId, ANNA.userId, {
      id,
      projectId: id.startsWith('WEB') ? 'web' : 'tkt',
      number: Number(id.split('-')[1]),
      type: IssueTypes.Task,
      title: id,
      status: IssueStatuses.Todo,
      priority: IssuePriorities.Medium,
      storyPoints: null,
      blocker: null,
      sprintId: null,
      updatedAt: new Date('2027-01-05T10:00:00Z'),
      ...fields,
    });

  const aSprint = (projectId: string, id: string, number: number, status: string) =>
    sprints.add(projectId, {
      id,
      number,
      name: `Спринт ${number}`,
      status,
      goal: null,
      committedPoints: null,
      startDate: '2027-01-04',
      endDate: '2027-01-17',
    });

  const listed = async () => {
    const issues = await useCase.execute(ANNA);
    return issues.map((issue) => ({
      id: issue.id,
      key: `${issue.projectKey}-${issue.number}`,
      activeSprint: issue.activeSprint,
    }));
  };

  it('names the project of each issue and its active sprint', async () => {
    aSprint('tkt', 'sprint-1', 1, 'active');
    anIssue('TKT-1', { status: IssueStatuses.InProgress, sprintId: 'sprint-1' });
    anIssue('WEB-1');

    expect(await listed()).toEqual([
      { id: 'TKT-1', key: 'TKT-1', activeSprint: { number: 1, name: 'Спринт 1' } },
      { id: 'WEB-1', key: 'WEB-1', activeSprint: null },
    ]);
  });

  it('leaves an epic and an issue of a planned sprint without an active sprint', async () => {
    aSprint('tkt', 'sprint-2', 2, 'planned');
    anIssue('TKT-1', { type: IssueTypes.Epic });
    anIssue('TKT-2', { sprintId: 'sprint-2' });

    expect(await listed()).toEqual([
      { id: 'TKT-1', key: 'TKT-1', activeSprint: null },
      { id: 'TKT-2', key: 'TKT-2', activeSprint: null },
    ]);
  });

  it('returns an empty list when nothing is assigned to the user', async () => {
    expect(await listed()).toEqual([]);
  });

  const order = async () => (await listed()).map((issue) => issue.id);

  it('puts an issue of an active sprint before a more urgent issue outside of one', async () => {
    aSprint('tkt', 'sprint-1', 1, 'active');
    anIssue('WEB-1', { priority: IssuePriorities.Urgent });
    anIssue('TKT-1', { priority: IssuePriorities.Low, sprintId: 'sprint-1' });

    expect(await order()).toEqual(['TKT-1', 'WEB-1']);
  });

  it('orders the issues of one group by priority', async () => {
    anIssue('TKT-1', { priority: IssuePriorities.Low });
    anIssue('TKT-2', { priority: IssuePriorities.Medium });
    anIssue('WEB-1', { priority: IssuePriorities.Urgent });
    anIssue('WEB-2', { priority: IssuePriorities.High });

    expect(await order()).toEqual(['WEB-1', 'WEB-2', 'TKT-2', 'TKT-1']);
  });

  it('puts the issue changed later first among issues of equal priority', async () => {
    anIssue('TKT-1', { updatedAt: new Date('2027-01-05T10:00:00Z') });
    anIssue('TKT-2', { updatedAt: new Date('2027-01-06T10:00:00Z') });

    expect(await order()).toEqual(['TKT-2', 'TKT-1']);
  });

  it('orders issues with equal priority and change time by id', async () => {
    anIssue('TKT-2');
    anIssue('TKT-1');

    expect(await order()).toEqual(['TKT-1', 'TKT-2']);
  });
});
