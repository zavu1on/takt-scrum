import { beforeEach, describe, expect, it } from 'vitest';
import { IssueTypes } from '../../domain/issue-enums.js';
import { IssueRefByNumber } from '../../domain/issue-ref.js';
import {
  IssueBlockedEvent,
  IssueDeletedEvent,
  IssueEventEpicChange,
  IssueUpdatedEvent,
} from '../../domain/issue-event.js';
import { IssueNotFoundError } from '../../domain/issues.errors.js';
import { FakeBacklogSprints } from '../../testing/fake-backlog-sprints.js';
import { IssueActionHandlers, type IssueAction } from '../issue-action-handlers.js';
import { FakeSprintScope } from '../../testing/fake-sprint-scope.js';
import { FakeProjectLock } from '../../testing/fake-project-lock.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryIssueActivityLog } from '../../testing/in-memory-issue-activity.log.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { anIssue } from '../../testing/issue.factory.js';
import { DeleteIssueUseCase } from './delete-issue.use-case.js';

describe('DeleteIssueUseCase', () => {
  let issues: InMemoryIssueRepository;
  let activity: InMemoryIssueActivityLog;
  let sprints: FakeBacklogSprints;
  let scope: FakeSprintScope;
  const now = new Date('2026-12-15T10:00:00Z');
  let deleteIssue: DeleteIssueUseCase;
  let reported: IssueAction[];

  beforeEach(() => {
    issues = new InMemoryIssueRepository();
    activity = new InMemoryIssueActivityLog();
    sprints = new FakeBacklogSprints();
    scope = new FakeSprintScope();
    reported = [];
    const actions = new IssueActionHandlers();
    actions.register((action) => {
      reported.push(action);
      return Promise.resolve();
    });
    deleteIssue = new DeleteIssueUseCase(
      issues,
      new FakeProjectLock(),
      sprints,
      scope,
      new ImmediateUnitOfWork(),
      activity,
      new FixedClock(now),
      actions,
    );
  });

  const remove = (ref = 'TKT-1') =>
    deleteIssue.execute({
      organizationId: 'org-1',
      projectId: 'project-1',
      projectKey: 'TKT',
      ref,
      actorUserId: 'user-vera',
    });

  it('marks the issue deleted and writes one event with the author and the time', async () => {
    await issues.add(anIssue({ number: 1 }));

    await remove();

    expect(await issues.findByRefForUpdate('project-1', new IssueRefByNumber(1))).toBeNull();
    expect(activity.all()).toHaveLength(1);
    const [event] = activity.all();
    expect(event).toBeInstanceOf(IssueDeletedEvent);
    expect(event).toMatchObject({ issueId: 'issue-1', actorId: 'user-vera', occurredAt: now });
  });

  it('reports the deletion of the issue', async () => {
    await issues.add(anIssue({ number: 1 }));

    await remove();

    expect(reported).toEqual([
      {
        kind: 'issueDeleted',
        organizationId: 'org-1',
        projectId: 'project-1',
        issueId: 'issue-1',
        actorUserId: 'user-vera',
        occurredAt: now,
        sprintId: null,
      },
    ]);
  });

  it('reports the sprint that the deleted issue was in', async () => {
    await issues.add(anIssue({ number: 1, sprintId: 'sprint-1' }));

    await remove();

    expect(reported).toMatchObject([{ kind: 'issueDeleted', sprintId: 'sprint-1' }]);
  });

  it('does not find an issue that is already deleted', async () => {
    await issues.add(anIssue({ number: 1 }));
    await remove();

    await expect(remove()).rejects.toThrow(IssueNotFoundError);
    expect(activity.all()).toHaveLength(1);
  });

  it('does not find an issue that is not in the project', async () => {
    await expect(remove('TKT-99')).rejects.toThrow(IssueNotFoundError);
  });

  it('takes the epic off the children of a deleted epic and writes an event for each', async () => {
    await issues.add(anIssue({ number: 1, epicId: 'issue-2', rank: 'i00000' }));
    await issues.add(
      anIssue({ number: 2, type: IssueTypes.Epic, title: 'Онбординг', rank: 'i00001' }),
    );
    await issues.add(anIssue({ number: 3, epicId: 'issue-2', rank: 'i00002' }));
    await issues.add(anIssue({ number: 4, rank: 'i00003' }));

    await remove('TKT-2');

    const child = await issues.findByRefForUpdate('project-1', new IssueRefByNumber(1));
    expect(child?.epicId).toBeNull();
    const events = activity.all();
    expect(events.map((event) => event.issueId)).toEqual(['issue-1', 'issue-3', 'issue-2']);
    const first = events[0] as IssueUpdatedEvent;
    expect(first.change).toEqual(
      new IssueEventEpicChange({ id: 'issue-2', key: 'TKT-2', title: 'Онбординг' }, null),
    );
    expect(events.every((event) => event.actorId === 'user-vera' && event.occurredAt === now)).toBe(
      true,
    );
    expect(events[2]).toBeInstanceOf(IssueDeletedEvent);
  });

  it('drops the link of the issues it blocks and keeps their reasons', async () => {
    await issues.add(
      anIssue({
        number: 1,
        rank: 'i00000',
        blocker: { reason: 'Нужны ключи', blockingIssueId: 'issue-5' },
      }),
    );
    await issues.add(
      anIssue({
        number: 3,
        rank: 'i00002',
        blocker: { reason: 'Нужен стенд', blockingIssueId: 'issue-5' },
      }),
    );
    await issues.add(
      anIssue({
        number: 4,
        rank: 'i00003',
        blocker: { reason: 'Другое', blockingIssueId: 'issue-4' },
      }),
    );
    await issues.add(anIssue({ number: 5, rank: 'i00004' }));

    await remove('TKT-5');

    const one = await issues.findByRefForUpdate('project-1', new IssueRefByNumber(1));
    expect(one?.blocker?.reason.value).toBe('Нужны ключи');
    expect(one?.blocker?.blockingIssueId).toBeNull();
    const events = activity.all();
    expect(events).toHaveLength(3);
    expect(events[0]).toBeInstanceOf(IssueBlockedEvent);
    expect(events[0]).toMatchObject({
      issueId: 'issue-1',
      reason: 'Нужны ключи',
      blockingIssue: null,
      actorId: 'user-vera',
    });
    expect(events[1]).toMatchObject({ issueId: 'issue-3', reason: 'Нужен стенд' });
    expect(events[2]).toBeInstanceOf(IssueDeletedEvent);
  });

  describe('in a sprint', () => {
    const addSprint = (status: string) =>
      sprints.add('project-1', {
        id: 'sprint-1',
        number: 1,
        name: 'Sprint 1',
        status,
        goal: null,
        committedPoints: null,
        startDate: '2026-12-01',
        endDate: '2026-12-14',
      });

    it('records the removal from the scope of an active sprint with the estimate and the author', async () => {
      addSprint('active');
      await issues.add(anIssue({ number: 1, storyPoints: 3, sprintId: 'sprint-1' }));

      await remove();

      expect(scope.removed).toEqual([
        {
          organizationId: 'org-1',
          projectId: 'project-1',
          sprintId: 'sprint-1',
          issueId: 'issue-1',
          actorUserId: 'user-vera',
          at: now,
          points: 3,
        },
      ]);
      expect(activity.all()).toHaveLength(1);
      expect(activity.all()[0]).toBeInstanceOf(IssueDeletedEvent);
    });

    it('does not touch the scope for a backlog issue', async () => {
      await issues.add(anIssue({ number: 1, storyPoints: 3 }));

      await remove();

      expect(scope.removed).toEqual([]);
    });

    it('does not touch the scope for an issue of a planned sprint', async () => {
      addSprint('planned');
      await issues.add(anIssue({ number: 1, storyPoints: 3, sprintId: 'sprint-1' }));

      await remove();

      expect(scope.removed).toEqual([]);
    });
  });
});
