import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IssueRefByNumber } from '../../domain/issue-ref.js';
import { IssueBlockedEvent, IssueEventTypes } from '../../domain/issue-event.js';
import {
  BlockingIssueNotFoundError,
  InvalidBlockReasonError,
  IssueNotFoundError,
} from '../../domain/issues.errors.js';
import { FakeProjectLock } from '../../testing/fake-project-lock.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryIssueActivityLog } from '../../testing/in-memory-issue-activity.log.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { anIssue } from '../../testing/issue.factory.js';
import { IssueActionHandlers, type IssueAction } from '../issue-action-handlers.js';
import { BlockIssueUseCase } from './block-issue.use-case.js';

describe('BlockIssueUseCase', () => {
  let issues: InMemoryIssueRepository;
  let activity: InMemoryIssueActivityLog;
  const now = new Date('2026-12-15T10:00:00Z');
  let projects: FakeProjectLock;
  let blockIssue: BlockIssueUseCase;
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
    blockIssue = new BlockIssueUseCase(
      issues,
      projects,
      new ImmediateUnitOfWork(),
      activity,
      new FixedClock(now),
      actions,
    );
  });

  const block = (reason: string, blockingIssueId: string | null = null, ref = 'TKT-1') =>
    blockIssue.execute({
      organizationId: 'org-1',
      projectId: 'project-1',
      projectKey: 'TKT',
      ref,
      actorUserId: 'user-anna',
      reason,
      blockingIssueId,
    });

  const storedIssue = async (number: number) =>
    (await issues.findByRefForUpdate('project-1', new IssueRefByNumber(number)))!;

  it('blocks the issue and writes one event with the reason and no blocking issue', async () => {
    await issues.add(anIssue({ number: 1 }));

    await block('  Ждём API  ');

    expect((await storedIssue(1)).blocker?.reason.value).toBe('Ждём API');
    const [event] = activity.all();
    expect(activity.all()).toHaveLength(1);
    expect(event).toBeInstanceOf(IssueBlockedEvent);
    expect(event).toMatchObject({
      type: IssueEventTypes.IssueBlocked,
      reason: 'Ждём API',
      blockingIssue: null,
      issueId: 'issue-1',
      actorId: 'user-anna',
      occurredAt: now,
    });
  });

  it('locks the project, then the backlog, the blocking issue row and the issue row', async () => {
    await issues.add(anIssue({ number: 1 }));
    await issues.add(anIssue({ number: 2, rank: 'i00001' }));
    const calls: string[] = [];
    for (const method of [
      'lockBacklog',
      'findBlockingIssueForShare',
      'findByRefForUpdate',
    ] as const) {
      const original = (issues[method] as (...args: unknown[]) => Promise<never>).bind(issues);
      vi.spyOn(issues, method).mockImplementation((...args: unknown[]) => {
        calls.push(method);
        return original(...args);
      });
    }
    const hold = vi.spyOn(projects, 'holdShared').mockImplementation(async () => {
      calls.push('holdShared');
    });

    await block('Ждём', 'issue-2');

    expect(calls).toEqual([
      'holdShared',
      'lockBacklog',
      'findBlockingIssueForShare',
      'findByRefForUpdate',
    ]);
    expect(hold).toHaveBeenCalledWith('org-1', 'project-1');
  });

  it('does not lock the backlog when there is no blocking issue', async () => {
    await issues.add(anIssue({ number: 1 }));
    const lock = vi.spyOn(issues, 'lockBacklog');

    await block('Ждём');

    expect(lock).not.toHaveBeenCalled();
  });

  it('keeps a snapshot of the blocking issue in the event', async () => {
    await issues.add(anIssue({ number: 1 }));
    await issues.add(anIssue({ number: 2, title: 'API', rank: 'i00001' }));

    await block('Ждём', 'issue-2');

    expect((await storedIssue(1)).blocker?.blockingIssueId).toBe('issue-2');
    expect(activity.all()[0]).toMatchObject({
      blockingIssue: { id: 'issue-2', key: 'TKT-2', title: 'API' },
    });
  });

  it('writes a new event when the reason is replaced', async () => {
    await issues.add(anIssue({ number: 1, blocker: { reason: 'Старая', blockingIssueId: null } }));

    await block('Новая');

    expect((await storedIssue(1)).blocker?.reason.value).toBe('Новая');
    expect(activity.all()).toHaveLength(1);
  });

  it('writes no event when the same block is set again', async () => {
    await issues.add(anIssue({ number: 1, blocker: { reason: 'Ждём', blockingIssueId: null } }));

    await block('Ждём');

    expect(activity.all()).toEqual([]);
  });

  const blockChanged = {
    kind: 'issueBlockChanged',
    organizationId: 'org-1',
    projectId: 'project-1',
    issueId: 'issue-1',
    actorUserId: 'user-anna',
    occurredAt: now,
    sprintId: 'sprint-1',
  };

  it('reports the block of an issue with its sprint', async () => {
    await issues.add(anIssue({ number: 1, sprintId: 'sprint-1' }));

    await block('Ждём');

    expect(reported).toEqual([blockChanged]);
  });

  it('reports a new reason of a blocked issue', async () => {
    await issues.add(
      anIssue({
        number: 1,
        sprintId: 'sprint-1',
        blocker: { reason: 'Старая', blockingIssueId: null },
      }),
    );

    await block('Новая');

    expect(reported).toEqual([blockChanged]);
  });

  it('reports nothing when the same block is set again', async () => {
    await issues.add(anIssue({ number: 1, blocker: { reason: 'Ждём', blockingIssueId: null } }));

    await block('Ждём');

    expect(reported).toEqual([]);
  });

  it('rejects an empty reason', async () => {
    await issues.add(anIssue({ number: 1 }));

    await expect(block('   ')).rejects.toThrow(InvalidBlockReasonError);
    expect(activity.all()).toEqual([]);
  });

  it('rejects a blocking issue that is not in the project', async () => {
    await issues.add(anIssue({ number: 1 }));
    await issues.add(anIssue({ number: 2, projectId: 'project-2', rank: 'i00001' }));

    await expect(block('Ждём', 'issue-2')).rejects.toThrow(BlockingIssueNotFoundError);
    await expect(block('Ждём', 'no-such-issue')).rejects.toThrow(BlockingIssueNotFoundError);
    expect((await storedIssue(1)).blocker).toBeNull();
  });

  it('rejects the issue itself as its blocking issue', async () => {
    await issues.add(anIssue({ number: 1 }));

    await expect(block('Ждём', 'issue-1')).rejects.toThrow(BlockingIssueNotFoundError);
    expect(activity.all()).toEqual([]);
  });

  it('does not find an issue that is not in the project', async () => {
    await expect(block('Ждём', null, 'TKT-99')).rejects.toThrow(IssueNotFoundError);
  });
});
