import { beforeEach, describe, expect, it } from 'vitest';
import { IssueTypes } from '../../domain/issue-enums.js';
import { IssueNotFoundError } from '../../domain/issues.errors.js';
import { anIssue } from '../../testing/issue.factory.js';
import { FakeBacklogSprints } from '../../testing/fake-backlog-sprints.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryIssueActivityLog } from '../../testing/in-memory-issue-activity.log.js';
import { FakeIssueNumberSequence } from '../../testing/fake-issue-number-sequence.js';
import { FakeIssueUserDirectory } from '../../testing/fake-issue-user-directory.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryIssueDetailQuery } from '../../testing/in-memory-issue-detail.query.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { InMemoryLabelRepository } from '../../testing/in-memory-label.repository.js';
import { CreateIssueUseCase } from './create-issue.use-case.js';
import { GetIssueUseCase } from './get-issue.use-case.js';

describe('GetIssueUseCase', () => {
  let issues: InMemoryIssueRepository;
  let users: FakeIssueUserDirectory;
  let createIssue: CreateIssueUseCase;
  let sprints: FakeBacklogSprints;
  let getIssue: GetIssueUseCase;

  beforeEach(() => {
    issues = new InMemoryIssueRepository();
    users = new FakeIssueUserDirectory();
    users.add({ userId: 'user-anna', name: 'Анна', avatarUrl: null });
    createIssue = new CreateIssueUseCase(
      issues,
      new FakeIssueNumberSequence(),
      new ImmediateUnitOfWork(),
      new InMemoryIssueActivityLog(),
      new FixedClock(new Date('2026-12-15T10:00:00Z')),
    );
    sprints = new FakeBacklogSprints();
    getIssue = new GetIssueUseCase(
      new InMemoryIssueDetailQuery(issues, new InMemoryLabelRepository()),
      users,
      sprints,
    );
  });

  const create = () =>
    createIssue.execute({
      organizationId: 'org-1',
      projectId: 'project-tkt',
      type: IssueTypes.Task,
      title: 'Настроить CI',
      storyPoints: 3,
      reporterId: 'user-anna',
    });

  it('reads a new issue with its author and without assignee, epic and labels', async () => {
    await create();

    const card = await getIssue.execute({
      projectId: 'project-tkt',
      projectKey: 'TKT',
      ref: 'TKT-1',
    });

    expect(card.issue).toMatchObject({
      number: 1,
      title: 'Настроить CI',
      type: 'task',
      status: 'backlog',
      priority: 'medium',
      storyPoints: 3,
      description: null,
      acceptanceCriteria: [],
      epic: null,
      labels: [],
    });
    expect(card.reporter).toEqual({ userId: 'user-anna', name: 'Анна', avatarUrl: null });
    expect(card.assignee).toBeNull();
    expect(card.sprint).toBeNull();
  });

  it('shows the sprint of an issue that lies in a sprint', async () => {
    sprints.add('project-tkt', {
      id: 'sprint-1',
      number: 1,
      name: 'Релиз 1.0',
      status: 'planned',
      goal: null,
      committedPoints: null,
      startDate: '2027-01-04',
      endDate: '2027-01-17',
    });
    await issues.add(
      anIssue({
        id: 'i1',
        number: 1,
        projectId: 'project-tkt',
        reporterId: 'user-anna',
        sprintId: 'sprint-1',
      }),
    );

    const card = await getIssue.execute({
      projectId: 'project-tkt',
      projectKey: 'TKT',
      ref: 'TKT-1',
    });

    expect(card.sprint).toEqual({
      id: 'sprint-1',
      number: 1,
      name: 'Релиз 1.0',
      status: 'planned',
    });
  });

  it('has no author when the author deleted the account', async () => {
    await create();
    const emptyDirectory = new FakeIssueUserDirectory();
    const reader = new GetIssueUseCase(
      new InMemoryIssueDetailQuery(issues, new InMemoryLabelRepository()),
      emptyDirectory,
      sprints,
    );

    const card = await reader.execute({
      projectId: 'project-tkt',
      projectKey: 'TKT',
      ref: 'TKT-1',
    });

    expect(card.reporter).toBeNull();
  });

  it('refuses an issue that the project does not have', async () => {
    await expect(
      getIssue.execute({ projectId: 'project-tkt', projectKey: 'TKT', ref: 'TKT-99' }),
    ).rejects.toBeInstanceOf(IssueNotFoundError);
  });

  it('refuses an address that is neither a key nor a UUID', async () => {
    await expect(
      getIssue.execute({ projectId: 'project-tkt', projectKey: 'TKT', ref: 'nonsense' }),
    ).rejects.toBeInstanceOf(IssueNotFoundError);
  });
});
