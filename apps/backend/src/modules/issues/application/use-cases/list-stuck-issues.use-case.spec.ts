import { beforeEach, describe, expect, it } from 'vitest';
import { WorkingCalendar } from '../../../../shared/domain/working-calendar.js';
import { WorkingDays } from '../../../../shared/domain/working-days.js';
import { IssueFields } from '../../domain/issue-change.js';
import { IssueAgingLevels, IssueStatuses } from '../../domain/issue-enums.js';
import {
  IssueBlockedEvent,
  IssueEventValueChange,
  IssueUnblockedEvent,
  IssueUpdatedEvent,
} from '../../domain/issue-event.js';
import { InMemoryIssueActivityLog } from '../../testing/in-memory-issue-activity.log.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { InMemorySprintIssuesQuery } from '../../testing/in-memory-sprint-issues.query.js';
import { anIssue } from '../../testing/issue.factory.js';
import { ListStuckIssuesUseCase } from './list-stuck-issues.use-case.js';

// The sprint starts on Monday 4 January and is completed on Friday 15 January 2027.
const START = new Date('2027-01-04T07:00:00Z');
const COMPLETION = new Date('2027-01-15T12:00:00Z');

describe('ListStuckIssuesUseCase', () => {
  let issues: InMemoryIssueRepository;
  let activity: InMemoryIssueActivityLog;
  let listStuck: ListStuckIssuesUseCase;

  const list = (...issueIds: string[]) =>
    listStuck.execute({
      projectId: 'project-1',
      stays: issueIds.map((issueId) => ({ issueId, from: START, to: COMPLETION })),
      calendar: new WorkingCalendar('UTC', WorkingDays.default()),
    });
  const moved = (issueId: string, at: string, from: IssueStatuses, to: IssueStatuses) =>
    activity.append([
      IssueUpdatedEvent.restore(
        {
          id: `event-${issueId}-${at}`,
          organizationId: 'org-1',
          projectId: 'project-1',
          issueId,
          actorId: 'user-1',
          occurredAt: new Date(at),
        },
        new IssueEventValueChange(IssueFields.Status, from, to),
      ),
    ]);

  const blockedOn = (issueId: string, from: string, to: string) => {
    const base = { organizationId: 'org-1', projectId: 'project-1', issueId, actorId: 'user-1' };
    return activity.append([
      IssueBlockedEvent.of(
        { ...base, id: `block-${issueId}-${from}`, occurredAt: new Date(from) },
        'Жду доступ',
        null,
      ),
      IssueUnblockedEvent.of({ ...base, id: `unblock-${issueId}-${to}`, occurredAt: new Date(to) }),
    ]);
  };

  beforeEach(() => {
    issues = new InMemoryIssueRepository();
    activity = new InMemoryIssueActivityLog();
    listStuck = new ListStuckIssuesUseCase(new InMemorySprintIssuesQuery(issues, activity));
  });

  it('names a stalled issue with its longest stall and leaves out a moving one', async () => {
    await issues.add(anIssue({ number: 1, title: 'Форма входа', status: IssueStatuses.Review }));
    await moved('issue-1', '2027-01-07T09:00:00Z', IssueStatuses.InProgress, IssueStatuses.Review);
    await issues.add(anIssue({ number: 2, status: IssueStatuses.Todo }));

    const { stalled } = await list('issue-1', 'issue-2');

    expect(stalled).toEqual({
      total: 1,
      issues: [
        {
          number: 1,
          title: 'Форма входа',
          deleted: false,
          aging: { days: 6, level: IssueAgingLevels.High },
        },
      ],
    });
  });

  it('names a blocked issue with its blocked days and leaves out one without any', async () => {
    await issues.add(anIssue({ number: 1, title: 'Описать API', status: IssueStatuses.Todo }));
    await blockedOn('issue-1', '2027-01-05T09:00:00Z', '2027-01-07T09:00:00Z');
    await issues.add(anIssue({ number: 2, status: IssueStatuses.Todo }));
    // Saturday and Sunday.
    await blockedOn('issue-2', '2027-01-09T09:00:00Z', '2027-01-10T09:00:00Z');

    const { blocked } = await list('issue-1', 'issue-2');

    expect(blocked).toEqual({
      total: 1,
      issues: [{ number: 1, title: 'Описать API', deleted: false, days: 3 }],
    });
  });

  /** An issue in progress, added to the sprint so that it stalls for the given working days. */
  const stalledFor = async (number: number, days: number) => {
    await issues.add(anIssue({ number, status: IssueStatuses.InProgress }));
    // The completion is on Friday 15 January, and the days before it are working days.
    const entry = { 3: '12', 4: '11', 5: '08', 7: '06' }[days];
    return {
      issueId: `issue-${number}`,
      from: new Date(`2027-01-${entry}T09:00:00Z`),
      to: COMPLETION,
    };
  };

  it('orders both lists by days from the longest, then by the number of the issue', async () => {
    const stays = [];
    for (const [number, days] of [
      [10, 5],
      [6, 3],
      [3, 3],
      [1, 5],
      [2, 7],
    ] as const) {
      stays.push(await stalledFor(number, days));
      await blockedOn(`issue-${number}`, '2027-01-04T09:00:00Z', '2027-01-20T09:00:00Z');
    }

    const { stalled, blocked } = await listStuck.execute({
      projectId: 'project-1',
      stays,
      calendar: new WorkingCalendar('UTC', WorkingDays.default()),
    });

    expect(stalled.issues.map(({ number, aging }) => [number, aging.days])).toEqual([
      [2, 7],
      [1, 5],
      [10, 5],
      [3, 3],
      [6, 3],
    ]);
    // The block lasts all the time, so the blocked days are the days of the stay.
    expect(blocked.issues.map(({ number, days }) => [number, days])).toEqual([
      [2, 8],
      [1, 6],
      [10, 6],
      [3, 4],
      [6, 4],
    ]);
  });

  it('gives at most 5 issues of each list and the number of all that fit it', async () => {
    const stays = [];
    for (const [number, days] of [
      [1, 5],
      [2, 7],
      [3, 3],
      [5, 4],
      [6, 3],
      [10, 5],
    ] as const) {
      stays.push(await stalledFor(number, days));
      await blockedOn(`issue-${number}`, '2027-01-04T09:00:00Z', '2027-01-20T09:00:00Z');
    }

    const { stalled, blocked } = await listStuck.execute({
      projectId: 'project-1',
      stays,
      calendar: new WorkingCalendar('UTC', WorkingDays.default()),
    });

    expect(stalled.total).toBe(6);
    expect(stalled.issues.map((issue) => issue.number)).toEqual([2, 1, 10, 5, 3]);
    expect(blocked.total).toBe(6);
    expect(blocked.issues.map((issue) => issue.number)).toEqual([2, 1, 10, 5, 3]);
  });

  it('names a deleted issue and marks it as deleted', async () => {
    await issues.add(
      anIssue({
        number: 1,
        title: 'Форма входа',
        status: IssueStatuses.InProgress,
        deletedAt: COMPLETION,
      }),
    );

    const { stalled } = await list('issue-1');

    expect(stalled.issues).toMatchObject([{ title: 'Форма входа', deleted: true }]);
  });
});
