import { beforeEach, describe, expect, it } from 'vitest';
import { IssueFields } from '../../domain/issue-change.js';
import { IssueEventValueChange, IssueUpdatedEvent } from '../../domain/issue-event.js';
import { IssueStatuses } from '../../domain/issue-enums.js';
import { IssueRefByNumber } from '../../domain/issue-ref.js';
import { IssueNotFoundError, IssueNotOnBoardError } from '../../domain/issues.errors.js';
import { FakeBacklogSprints } from '../../testing/fake-backlog-sprints.js';
import { FakeProjectLock } from '../../testing/fake-project-lock.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryIssueActivityLog } from '../../testing/in-memory-issue-activity.log.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { anIssue } from '../../testing/issue.factory.js';
import { IssueActionHandlers, type IssueAction } from '../issue-action-handlers.js';
import {
  type MoveIssueOnBoardCommand,
  MoveIssueOnBoardUseCase,
} from './move-issue-on-board.use-case.js';

const sprint = (id: string, number: number, status: string) => ({
  id,
  number,
  name: `Спринт ${number}`,
  status,
  goal: null,
  committedPoints: null,
  startDate: '2027-01-04',
  endDate: '2027-01-17',
});

describe('MoveIssueOnBoardUseCase', () => {
  const now = new Date('2027-01-08T10:00:00Z');
  let issues: InMemoryIssueRepository;
  let sprints: FakeBacklogSprints;
  let activity: InMemoryIssueActivityLog;
  let moveOnBoard: MoveIssueOnBoardUseCase;
  let reported: IssueAction[];

  beforeEach(() => {
    issues = new InMemoryIssueRepository();
    sprints = new FakeBacklogSprints();
    sprints.add('project-1', sprint('s1', 1, 'active'), sprint('s2', 2, 'planned'));
    activity = new InMemoryIssueActivityLog();
    reported = [];
    const actions = new IssueActionHandlers();
    actions.register((action) => {
      reported.push(action);
      return Promise.resolve();
    });
    moveOnBoard = new MoveIssueOnBoardUseCase(
      new FakeProjectLock(),
      issues,
      sprints,
      new ImmediateUnitOfWork(),
      activity,
      new FixedClock(now),
      actions,
    );
  });

  const move = (status: MoveIssueOnBoardCommand['status'], ref = 'TKT-1') =>
    moveOnBoard.execute({
      organizationId: 'org-1',
      projectId: 'project-1',
      projectKey: 'TKT',
      ref,
      status,
      actorUserId: 'user-boris',
    });

  const stored = async (number = 1) =>
    (await issues.findByRefForUpdate('project-1', new IssueRefByNumber(number)))!;

  it('changes the status of an issue of the active sprint', async () => {
    await issues.add(anIssue({ status: IssueStatuses.Todo, sprintId: 's1' }));

    await move(IssueStatuses.InProgress);

    expect((await stored()).status).toBe(IssueStatuses.InProgress);
  });

  it('records the status change with the author and the time in the history', async () => {
    await issues.add(anIssue({ id: 'issue-1', status: IssueStatuses.Review, sprintId: 's1' }));

    await move(IssueStatuses.Done);

    expect(activity.all()).toHaveLength(1);
    const [event] = activity.all();
    expect(event).toBeInstanceOf(IssueUpdatedEvent);
    expect(event).toMatchObject({
      issueId: 'issue-1',
      organizationId: 'org-1',
      projectId: 'project-1',
      actorId: 'user-boris',
      occurredAt: now,
    });
    expect((event as IssueUpdatedEvent).change).toEqual(
      new IssueEventValueChange(IssueFields.Status, 'review', 'done'),
    );
  });

  it('sets the completion time when the issue moves to done and clears it when it moves back', async () => {
    await issues.add(anIssue({ status: IssueStatuses.Review, sprintId: 's1' }));

    await move(IssueStatuses.Done);
    expect((await stored()).completedAt).toEqual(now);

    await move(IssueStatuses.InProgress);
    expect((await stored()).completedAt).toBeNull();
  });

  it('writes no history entry when the status is the same', async () => {
    await issues.add(anIssue({ status: IssueStatuses.Review, sprintId: 's1' }));

    await move(IssueStatuses.Review);

    expect(activity.all()).toEqual([]);
    expect((await stored()).status).toBe(IssueStatuses.Review);
  });

  it('moves an issue with the status backlog out of it', async () => {
    await issues.add(anIssue({ status: IssueStatuses.Backlog, sprintId: 's1' }));

    await move(IssueStatuses.Todo);

    expect((await stored()).status).toBe(IssueStatuses.Todo);
  });

  it('rejects an issue of the backlog and leaves it unchanged', async () => {
    await issues.add(anIssue({ status: IssueStatuses.Backlog, sprintId: null }));

    await expect(move(IssueStatuses.InProgress)).rejects.toBeInstanceOf(IssueNotOnBoardError);

    expect((await stored()).status).toBe(IssueStatuses.Backlog);
    expect(activity.all()).toEqual([]);
  });

  it('rejects an issue of a planned sprint and leaves it unchanged', async () => {
    await issues.add(anIssue({ status: IssueStatuses.Todo, sprintId: 's2' }));

    await expect(move(IssueStatuses.Done)).rejects.toBeInstanceOf(IssueNotOnBoardError);

    expect((await stored()).status).toBe(IssueStatuses.Todo);
    expect((await stored()).completedAt).toBeNull();
    expect(activity.all()).toEqual([]);
  });

  it('rejects an unknown issue', async () => {
    await expect(move(IssueStatuses.Done, 'TKT-99')).rejects.toBeInstanceOf(IssueNotFoundError);
  });

  it('rejects a deleted issue as unknown', async () => {
    await issues.add(anIssue({ sprintId: 's1', deletedAt: new Date('2027-01-05T00:00:00Z') }));

    await expect(move(IssueStatuses.Done)).rejects.toBeInstanceOf(IssueNotFoundError);
  });

  it('reports the status change with the assignee of the issue', async () => {
    await issues.add(
      anIssue({
        id: 'issue-1',
        status: IssueStatuses.InProgress,
        sprintId: 's1',
        assigneeId: 'user-vera',
      }),
    );

    await move(IssueStatuses.Done);

    expect(reported).toEqual([
      {
        kind: 'issueChanged',
        organizationId: 'org-1',
        projectId: 'project-1',
        issueId: 'issue-1',
        actorUserId: 'user-boris',
        occurredAt: now,
        sprintId: 's1',
        assigneeId: 'user-vera',
        assigned: false,
        statusChange: { from: 'in_progress', to: 'done' },
      },
    ]);
  });

  it('reports nothing when the issue is moved into its own column', async () => {
    await issues.add(
      anIssue({ status: IssueStatuses.Review, sprintId: 's1', assigneeId: 'user-vera' }),
    );

    await move(IssueStatuses.Review);

    expect(reported).toEqual([]);
  });
});
