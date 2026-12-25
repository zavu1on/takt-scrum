import { beforeEach, describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { WorkingCalendar } from '../../../../shared/domain/working-calendar.js';
import { WorkingDays } from '../../../../shared/domain/working-days.js';
import { IssueStatuses } from '../../domain/issue-enums.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { InMemorySprintIssuesQuery } from '../../testing/in-memory-sprint-issues.query.js';
import { anIssue } from '../../testing/issue.factory.js';
import { ListSprintWorkUseCase } from './list-sprint-work.use-case.js';

describe('ListSprintWorkUseCase', () => {
  let issues: InMemoryIssueRepository;
  let listSprintWork: ListSprintWorkUseCase;

  const list = (today: string) =>
    listSprintWork.execute({
      projectId: 'project-1',
      sprintId: 'sprint-1',
      calendar: new WorkingCalendar('UTC', WorkingDays.default()),
      today: CalendarDate.parse(today),
    });
  /** Monday 4 January 2027. */
  const monday = new Date('2027-01-04T12:00:00Z');

  beforeEach(() => {
    issues = new InMemoryIssueRepository();
    listSprintWork = new ListSprintWorkUseCase(new InMemorySprintIssuesQuery(issues));
  });

  it('marks an issue in progress since Monday as stale on Thursday, not on Wednesday', async () => {
    await issues.add(
      anIssue({
        sprintId: 'sprint-1',
        status: IssueStatuses.InProgress,
        statusChangedAt: monday,
      }),
    );

    expect(await list('2027-01-06')).toMatchObject([{ stale: false }]);
    expect(await list('2027-01-07')).toMatchObject([{ stale: true }]);
  });

  it('gives the number, title, estimate, status, assignee and block of each issue', async () => {
    await issues.add(
      anIssue({
        sprintId: 'sprint-1',
        number: 7,
        title: 'Форма входа',
        status: IssueStatuses.Todo,
        storyPoints: 5,
        assigneeId: 'user-boris',
        blocker: { reason: 'Жду доступ', blockingIssueId: null },
        statusChangedAt: monday,
      }),
    );

    expect(await list('2027-01-15')).toEqual([
      {
        id: 'issue-7',
        number: 7,
        title: 'Форма входа',
        storyPoints: 5,
        status: IssueStatuses.Todo,
        assigneeId: 'user-boris',
        blocked: true,
        stale: false,
      },
    ]);
  });
});
