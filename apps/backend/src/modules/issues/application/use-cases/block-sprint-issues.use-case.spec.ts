import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IssueStatuses } from '../../domain/issue-enums.js';
import { IssueBlockedEvent } from '../../domain/issue-event.js';
import { IssueRefByNumber } from '../../domain/issue-ref.js';
import { SprintIssuesUnavailableError } from '../../domain/issues.errors.js';
import { FakeProjectLock } from '../../testing/fake-project-lock.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryIssueActivityLog } from '../../testing/in-memory-issue-activity.log.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { anIssue } from '../../testing/issue.factory.js';
import { IssueActionHandlers, type IssueAction } from '../issue-action-handlers.js';
import { BlockSprintIssuesUseCase } from './block-sprint-issues.use-case.js';

describe('BlockSprintIssuesUseCase', () => {
  const now = new Date('2027-01-11T09:00:00Z');
  let issues: InMemoryIssueRepository;
  let activity: InMemoryIssueActivityLog;
  let projects: FakeProjectLock;
  let blockSprintIssues: BlockSprintIssuesUseCase;
  let reported: IssueAction[];

  beforeEach(() => {
    issues = new InMemoryIssueRepository();
    activity = new InMemoryIssueActivityLog();
    projects = new FakeProjectLock();
    reported = [];
    const actions = new IssueActionHandlers();
    actions.register((action) => {
      reported.push(action);
      return Promise.resolve();
    });
    blockSprintIssues = new BlockSprintIssuesUseCase(
      issues,
      projects,
      new ImmediateUnitOfWork(),
      activity,
      new FixedClock(now),
      actions,
    );
  });

  const block = (...issueIds: string[]) =>
    blockSprintIssues.execute({
      organizationId: 'org-1',
      projectId: 'project-1',
      sprintId: 'sprint-1',
      issueIds,
      actorUserId: 'user-boris',
      reason: 'Жду доступ',
    });

  const anIssueOfTheSprint = (number: number, options: Parameters<typeof anIssue>[0] = {}) =>
    issues.add(
      anIssue({
        id: `00000000-0000-7000-8000-00000000000${number}`,
        number,
        rank: `i0000${number}`,
        sprintId: 'sprint-1',
        status: IssueStatuses.InProgress,
        ...options,
      }),
    );

  const id = (number: number) => `00000000-0000-7000-8000-00000000000${number}`;

  const storedIssue = async (number: number) =>
    (await issues.findByRefForUpdate('project-1', new IssueRefByNumber(number)))!;

  it('blocks each issue with the reason and writes one event of the actor for each', async () => {
    await anIssueOfTheSprint(1);
    await anIssueOfTheSprint(2);

    await block(id(1), id(2));

    for (const number of [1, 2]) {
      const issue = await storedIssue(number);
      expect(issue.blocker?.reason.value).toBe('Жду доступ');
      expect(issue.blocker?.blockingIssueId).toBeNull();
      expect(issue.status).toBe(IssueStatuses.InProgress);
    }
    expect(activity.all()).toHaveLength(2);
    expect(activity.all().every((event) => event instanceof IssueBlockedEvent)).toBe(true);
    expect(activity.all()).toMatchObject(
      [1, 2].map((number) => ({
        issueId: id(number),
        actorId: 'user-boris',
        reason: 'Жду доступ',
        blockingIssue: null,
        occurredAt: now,
      })),
    );
  });

  it('names every issue that is not open in the sprint and blocks none', async () => {
    await anIssueOfTheSprint(1);
    await anIssueOfTheSprint(2, { deletedAt: now });
    await anIssueOfTheSprint(3, { status: IssueStatuses.Done });
    await anIssueOfTheSprint(4, { sprintId: null });
    await anIssueOfTheSprint(5, { projectId: 'project-2', organizationId: 'org-2' });

    const error: unknown = await block(id(1), id(2), id(3), id(4), id(5)).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(SprintIssuesUnavailableError);
    expect((error as SprintIssuesUnavailableError).issueIds).toEqual([id(2), id(3), id(4), id(5)]);
    expect((await storedIssue(1)).blocker).toBeNull();
    expect(activity.all()).toEqual([]);
  });

  it('leaves a blocked issue as it is and writes no event for it', async () => {
    await anIssueOfTheSprint(1, {
      blocker: { reason: 'Нужны ключи', blockingIssueId: id(5) },
    });
    await anIssueOfTheSprint(2);

    await block(id(1), id(2));

    expect((await storedIssue(1)).blocker?.reason.value).toBe('Нужны ключи');
    expect((await storedIssue(1)).blocker?.blockingIssueId).toBe(id(5));
    expect((await storedIssue(2)).blocker?.reason.value).toBe('Жду доступ');
    expect(activity.all()).toMatchObject([{ issueId: id(2) }]);
    expect(activity.all()).toHaveLength(1);
  });

  it('reports each issue that it blocks, and no issue that was blocked before', async () => {
    await anIssueOfTheSprint(1, { blocker: { reason: 'Нужны ключи', blockingIssueId: null } });
    await anIssueOfTheSprint(2);
    await anIssueOfTheSprint(3);

    await block(id(1), id(2), id(3));

    expect(reported).toEqual(
      [2, 3].map((number) => ({
        kind: 'issueBlockChanged',
        organizationId: 'org-1',
        projectId: 'project-1',
        issueId: id(number),
        actorUserId: 'user-boris',
        occurredAt: now,
        sprintId: 'sprint-1',
      })),
    );
  });

  it('locks the project, then the backlog, then the issue rows', async () => {
    await anIssueOfTheSprint(1);
    const calls: string[] = [];
    vi.spyOn(projects, 'holdShared').mockImplementation(async () => {
      calls.push('holdShared');
    });
    for (const method of ['lockBacklog', 'findByRefForUpdate'] as const) {
      const original = (issues[method] as (...args: unknown[]) => Promise<never>).bind(issues);
      vi.spyOn(issues, method).mockImplementation((...args: unknown[]) => {
        calls.push(method);
        return original(...args);
      });
    }

    await block(id(1));

    expect(calls).toEqual(['holdShared', 'lockBacklog', 'findByRefForUpdate']);
  });
});
