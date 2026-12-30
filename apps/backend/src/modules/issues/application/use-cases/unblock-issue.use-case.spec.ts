import { beforeEach, describe, expect, it } from 'vitest';
import { IssueRefByNumber } from '../../domain/issue-ref.js';
import { IssueEventTypes } from '../../domain/issue-event.js';
import { IssueNotFoundError } from '../../domain/issues.errors.js';
import { FakeProjectLock } from '../../testing/fake-project-lock.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryIssueActivityLog } from '../../testing/in-memory-issue-activity.log.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { anIssue } from '../../testing/issue.factory.js';
import { IssueActionHandlers, type IssueAction } from '../issue-action-handlers.js';
import { UnblockIssueUseCase } from './unblock-issue.use-case.js';

describe('UnblockIssueUseCase', () => {
  let issues: InMemoryIssueRepository;
  let activity: InMemoryIssueActivityLog;
  const now = new Date('2026-12-15T10:00:00Z');
  let unblockIssue: UnblockIssueUseCase;
  let reported: IssueAction[];

  beforeEach(() => {
    issues = new InMemoryIssueRepository();
    activity = new InMemoryIssueActivityLog();
    reported = [];
    const actions = new IssueActionHandlers();
    actions.register((action) => {
      reported.push(action);
      return Promise.resolve();
    });
    unblockIssue = new UnblockIssueUseCase(
      issues,
      new FakeProjectLock(),
      new ImmediateUnitOfWork(),
      activity,
      new FixedClock(now),
      actions,
    );
  });

  const unblock = (ref = 'TKT-1') =>
    unblockIssue.execute({
      organizationId: 'org-1',
      projectId: 'project-1',
      projectKey: 'TKT',
      ref,
      actorUserId: 'user-vera',
    });

  it('clears the block and writes one event with the author', async () => {
    await issues.add(anIssue({ number: 1, blocker: { reason: 'Ждём', blockingIssueId: null } }));

    await unblock();

    const issue = await issues.findByRefForUpdate('project-1', new IssueRefByNumber(1));
    expect(issue?.blocker).toBeNull();
    expect(activity.all()).toHaveLength(1);
    expect(activity.all()[0]).toMatchObject({
      type: IssueEventTypes.IssueUnblocked,
      issueId: 'issue-1',
      actorId: 'user-vera',
      occurredAt: now,
    });
  });

  it('writes no event for an issue that is not blocked', async () => {
    await issues.add(anIssue({ number: 1 }));

    await unblock();

    expect(activity.all()).toEqual([]);
  });

  it('reports the removed block with the sprint of the issue', async () => {
    await issues.add(
      anIssue({
        number: 1,
        sprintId: 'sprint-1',
        blocker: { reason: 'Ждём', blockingIssueId: null },
      }),
    );

    await unblock();

    expect(reported).toEqual([
      {
        kind: 'issueBlockChanged',
        organizationId: 'org-1',
        projectId: 'project-1',
        issueId: 'issue-1',
        actorUserId: 'user-vera',
        occurredAt: now,
        sprintId: 'sprint-1',
      },
    ]);
  });

  it('reports nothing for an issue that is not blocked', async () => {
    await issues.add(anIssue({ number: 1, sprintId: 'sprint-1' }));

    await unblock();

    expect(reported).toEqual([]);
  });

  it('does not find an issue that is not in the project', async () => {
    await expect(unblock('TKT-99')).rejects.toThrow(IssueNotFoundError);
  });
});
