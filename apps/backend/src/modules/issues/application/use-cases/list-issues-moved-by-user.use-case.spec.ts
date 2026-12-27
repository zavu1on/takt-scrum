import { beforeEach, describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { WorkingCalendar } from '../../../../shared/domain/working-calendar.js';
import { WorkingDays } from '../../../../shared/domain/working-days.js';
import { IssueStatuses } from '../../domain/issue-enums.js';
import { InMemoryStatusChangesQuery } from '../../testing/in-memory-status-changes.query.js';
import { ListIssuesMovedByUserUseCase } from './list-issues-moved-by-user.use-case.js';

// 2027-01-08 is a Friday and 2027-01-11 is a Monday.
const MONDAY = '2027-01-11';

describe('ListIssuesMovedByUserUseCase', () => {
  let changes: InMemoryStatusChangesQuery;
  let listMoved: ListIssuesMovedByUserUseCase;
  let saved: number;

  beforeEach(() => {
    changes = new InMemoryStatusChangesQuery();
    listMoved = new ListIssuesMovedByUserUseCase(changes);
    saved = 0;
  });

  /** Stores a status change of `TKT-<number>`, by default by Boris in the project `TKT`. */
  const moved = (
    number: number,
    at: string,
    { status = IssueStatuses.InProgress, actor = 'boris', projectId = 'project-tkt' } = {},
  ) => {
    saved += 1;
    changes.add(projectId, actor, {
      id: `event-${String(saved).padStart(3, '0')}`,
      issueId: `${projectId}-issue-${number}`,
      number,
      title: `Задача ${number}`,
      status,
      occurredAt: new Date(at),
    });
  };

  const list = (day: string, timeZone = 'Europe/Moscow') =>
    listMoved.execute({
      projectId: 'project-tkt',
      projectKey: 'TKT',
      actorUserId: 'boris',
      calendar: new WorkingCalendar(timeZone, WorkingDays.default()),
      day: CalendarDate.parse(day),
    });
  const keys = async (day: string, timeZone?: string) =>
    (await list(day, timeZone)).map((issue) => issue.key);

  it('gives the issues in the order of their status changes with the current facts', async () => {
    moved(1, '2027-01-11T09:00:00Z', { status: IssueStatuses.Done });
    moved(2, '2027-01-11T08:00:00Z');

    expect(await list(MONDAY)).toEqual([
      { key: 'TKT-2', title: 'Задача 2', status: 'in_progress' },
      { key: 'TKT-1', title: 'Задача 1', status: 'done' },
    ]);
  });

  it('gives one row per issue, placed by its last change, also when the times are equal', async () => {
    moved(1, '2027-01-11T08:00:00Z', { status: IssueStatuses.Done });
    moved(2, '2027-01-11T08:00:00Z');
    moved(1, '2027-01-11T08:00:00Z', { status: IssueStatuses.Done });

    expect(await keys(MONDAY)).toEqual(['TKT-2', 'TKT-1']);
  });

  it.each([
    ['Europe/Moscow', '2027-01-10T21:00:00Z', '2027-01-11T20:59:59Z'],
    ['Pacific/Kiritimati', '2027-01-10T10:00:00Z', '2027-01-11T09:59:59Z'],
    ['Etc/GMT+12', '2027-01-11T12:00:00Z', '2027-01-12T11:59:59Z'],
  ])('takes exactly the day of the organization in %s', async (timeZone, first, last) => {
    moved(1, new Date(Date.parse(first) - 1000).toISOString());
    moved(2, first);
    moved(3, last);
    moved(4, new Date(Date.parse(last) + 1000).toISOString());

    expect(await keys(MONDAY, timeZone)).toEqual(['TKT-2', 'TKT-3']);
  });

  it('leaves out the work of the weekend when the day is the Friday before it', async () => {
    moved(1, '2027-01-08T09:00:00Z');
    moved(2, '2027-01-09T09:00:00Z');

    expect(await keys('2027-01-08')).toEqual(['TKT-1']);
  });

  it('leaves out other people, other projects and the work of today', async () => {
    moved(1, '2027-01-11T09:00:00Z', { actor: 'anna' });
    moved(1, '2027-01-11T09:00:00Z', { projectId: 'project-web' });
    moved(4, '2027-01-12T09:00:00Z');

    expect(await keys(MONDAY)).toEqual([]);
  });
});
