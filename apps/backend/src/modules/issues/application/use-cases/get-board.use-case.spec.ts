import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkingDays } from '../../../../shared/domain/working-days.js';
import { IssuePriorities, IssueStatuses, IssueTypes } from '../../domain/issue-enums.js';
import { FakeBacklogSprints } from '../../testing/fake-backlog-sprints.js';
import { FakeIssueUserDirectory } from '../../testing/fake-issue-user-directory.js';
import { InMemoryBoardQuery } from '../../testing/in-memory-board.query.js';
import { InMemoryIssueRepository } from '../../testing/in-memory-issue.repository.js';
import { InMemoryLabelRepository } from '../../testing/in-memory-label.repository.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryOrganizationCalendar } from '../../testing/in-memory-organization-calendar.js';
import { anIssue } from '../../testing/issue.factory.js';
import { GetBoardUseCase } from './get-board.use-case.js';

const COMMAND = { projectId: 'project-1', organizationId: 'org-1', membershipId: 'membership-1' };

// Thursday 7 January 2027 in Moscow, while it is still Wednesday the 6th in UTC.
const NOW = new Date('2027-01-06T21:30:00Z');

const sprint = (id: string, number: number, status: string) => ({
  id,
  number,
  name: `Спринт ${number}`,
  status,
  goal: 'Запустить онбординг',
  committedPoints: 8,
  startDate: '2027-01-04',
  endDate: '2027-01-17',
});

describe('GetBoardUseCase', () => {
  let issues: InMemoryIssueRepository;
  let sprints: FakeBacklogSprints;
  let users: FakeIssueUserDirectory;
  let calendar: InMemoryOrganizationCalendar;
  let getBoard: GetBoardUseCase;

  beforeEach(() => {
    issues = new InMemoryIssueRepository();
    sprints = new FakeBacklogSprints();
    users = new FakeIssueUserDirectory();
    users.add({ userId: 'user-anna', name: 'Анна', avatarUrl: 'https://cdn/anna.webp' });
    calendar = new InMemoryOrganizationCalendar('Europe/Moscow', WorkingDays.default());
    getBoard = new GetBoardUseCase(
      new InMemoryBoardQuery(issues, new InMemoryLabelRepository()),
      sprints,
      users,
      calendar,
      new FixedClock(NOW),
    );
  });

  it('returns the active sprint with its issues', async () => {
    sprints.add('project-1', sprint('s1', 1, 'active'));
    await issues.add(
      anIssue({
        id: 'i1',
        number: 1,
        type: IssueTypes.Story,
        status: IssueStatuses.InProgress,
        priority: IssuePriorities.High,
        storyPoints: 5,
        sprintId: 's1',
        rank: 'i00001',
      }),
    );
    await issues.add(anIssue({ id: 'i2', number: 2, sprintId: 's1', rank: 'i00000' }));
    await issues.add(anIssue({ id: 'i3', number: 3, rank: 'i00002' }));

    const board = await getBoard.execute(COMMAND);

    expect(board.sprint).toMatchObject({ id: 's1', name: 'Спринт 1', status: 'active' });
    expect(board.issues.map((issue) => issue.number)).toEqual([2, 1]);
    expect(board.issues[1]).toMatchObject({
      id: 'i1',
      status: IssueStatuses.InProgress,
      priority: IssuePriorities.High,
      storyPoints: 5,
      assignee: null,
      labels: [],
    });
  });

  it('shows the name and the avatar of the assignee', async () => {
    sprints.add('project-1', sprint('s1', 1, 'active'));
    await issues.add(anIssue({ id: 'i1', sprintId: 's1', assigneeId: 'user-anna' }));

    const board = await getBoard.execute(COMMAND);

    expect(board.issues[0]?.assignee).toEqual({
      userId: 'user-anna',
      name: 'Анна',
      avatarUrl: 'https://cdn/anna.webp',
    });
  });

  it('shows no assignee when the account of the assignee is deleted', async () => {
    sprints.add('project-1', sprint('s1', 1, 'active'));
    await issues.add(anIssue({ id: 'i1', sprintId: 's1', assigneeId: 'user-deleted' }));

    const board = await getBoard.execute(COMMAND);

    expect(board.issues[0]?.assignee).toBeNull();
  });

  it('returns the id of the epic of an issue and null for an issue without an epic', async () => {
    sprints.add('project-1', sprint('s1', 1, 'active'));
    await issues.add(anIssue({ id: 'i1', sprintId: 's1', epicId: 'epic-8', rank: 'i00000' }));
    await issues.add(anIssue({ id: 'i2', number: 2, sprintId: 's1', rank: 'i00001' }));

    const board = await getBoard.execute(COMMAND);

    expect(board.issues.map((issue) => issue.epicId)).toEqual(['epic-8', null]);
  });

  it('returns no sprint and no issues for a project without sprints', async () => {
    expect(await getBoard.execute(COMMAND)).toEqual({
      sprint: null,
      issues: [],
    });
  });

  it('returns no sprint and no issues for a project with only a planned sprint', async () => {
    sprints.add('project-1', sprint('s1', 1, 'planned'));
    await issues.add(anIssue({ id: 'i1', sprintId: 's1' }));

    expect(await getBoard.execute(COMMAND)).toEqual({
      sprint: null,
      issues: [],
    });
  });

  it('counts the aging of each issue by the calendar and the current day of the organization', async () => {
    sprints.add('project-1', sprint('s1', 1, 'active'));
    const statusChangedAt = new Date('2027-01-04T12:00:00Z');
    await issues.add(
      anIssue({
        id: 'i1',
        sprintId: 's1',
        status: IssueStatuses.InProgress,
        statusChangedAt,
        rank: 'i00000',
      }),
    );
    await issues.add(
      anIssue({
        id: 'i2',
        number: 2,
        sprintId: 's1',
        status: IssueStatuses.Todo,
        statusChangedAt,
        rank: 'i00001',
      }),
    );

    const board = await getBoard.execute(COMMAND);

    expect(board.issues.map((issue) => issue.aging)).toEqual([{ days: 3, level: 'low' }, null]);
  });

  it('does not read the calendar for a project without an active sprint', async () => {
    const read = vi.spyOn(calendar, 'of');

    await getBoard.execute(COMMAND);

    expect(read).not.toHaveBeenCalled();
  });
});
