import { describe, expect, it } from 'vitest';
import { WorkingDays } from '../../../../shared/domain/working-days.js';
import { SprintScopeItem } from '../../domain/sprint-scope-item.js';
import {
  IssueAddedToSprint,
  IssueEstimateChangedInSprint,
  IssueRemovedFromSprint,
  type SprintScopeChangeBase,
} from '../../domain/sprint-scope-change.js';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import {
  SprintNotFoundError,
  SprintNotStartedError,
  SprintTooLongForBurndownError,
} from '../../domain/sprints.errors.js';
import { FakeSprintIssues } from '../../testing/fake-sprint-issues.js';
import { FakeSprintUserDirectory } from '../../testing/fake-sprint-user-directory.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryOrganizationCalendar } from '../../testing/in-memory-organization-calendar.js';
import { InMemorySprintScopeRepository } from '../../testing/in-memory-sprint-scope.repository.js';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { aSprint } from '../../testing/sprint.factory.js';
import { SprintIssuesGateway } from '../sprint-issues-gateway.js';
import { SprintScopeLogReader } from '../sprint-scope-log-reader.js';
import { GetSprintBurndownUseCase } from './get-sprint-burndown.use-case.js';

/** The use case on in-memory adapters; today is 11 January 2027 in Moscow. */
const setup = () => {
  const sprints = new InMemorySprintRepository();
  const issues = new FakeSprintIssues();
  const gateway = new SprintIssuesGateway();
  gateway.bind(issues);
  const scope = new InMemorySprintScopeRepository();
  const users = new FakeSprintUserDirectory();
  users.add({ userId: 'anna', name: 'Анна', avatarUrl: null });
  const useCase = new GetSprintBurndownUseCase(
    sprints,
    new InMemoryOrganizationCalendar('Europe/Moscow', WorkingDays.default()),
    scope,
    new SprintScopeLogReader(scope, gateway, users),
    gateway,
    new FixedClock(new Date('2027-01-11T07:00:00Z')),
  );
  const burndown = (number: number) =>
    useCase.execute({
      organizationId: 'org-1',
      membershipId: 'membership-1',
      projectId: 'project-1',
      number,
    });
  return { sprints, issues, scope, burndown };
};

/** A log entry of `sprint-1` at 10:00 Moscow of the day. */
const entry = (
  id: string,
  issueId: string,
  actorId: string,
  day: string,
): SprintScopeChangeBase => ({
  id,
  organizationId: 'org-1',
  sprintId: 'sprint-1',
  issueId,
  actorId,
  occurredAt: new Date(`${day}T07:00:00Z`),
});

/** An active sprint from 4 January with `TKT-1` of 5, `TKT-2` of 2 and `TKT-3` of 13 committed. */
const aWeek = async () => {
  const s = setup();
  await s.sprints.add(
    aSprint({
      number: 1,
      status: SprintStatuses.Active,
      startedAt: new Date('2027-01-04T07:00:00Z'),
      committedPoints: 20,
    }),
  );
  [5, 2, 13].forEach((pointsAtAdd, index) => {
    s.scope.items.push(
      SprintScopeItem.restore({
        sprintId: 'sprint-1',
        issueId: `issue-${index + 1}`,
        organizationId: 'org-1',
        addedAt: new Date('2027-01-04T07:00:00Z'),
        removedAt: null,
        committed: true,
        pointsAtAdd,
        outcome: null,
      }),
    );
  });
  for (const number of [1, 2, 3, 4]) {
    s.issues.refOf({
      id: `issue-${number}`,
      number,
      title: `Задача ${number}`,
      deleted: false,
    });
  }
  return s;
};

describe('GetSprintBurndownUseCase', () => {
  it('lists the scope changes from the oldest with their day, issue and author', async () => {
    const s = await aWeek();
    s.scope.items.push(
      SprintScopeItem.addAfterStart({
        sprintId: 'sprint-1',
        issueId: 'issue-4',
        organizationId: 'org-1',
        points: 3,
        at: new Date('2027-01-07T07:00:00Z'),
      }),
    );
    s.scope.changes.push(
      IssueRemovedFromSprint.of(entry('change-3', 'issue-1', 'gone', '2027-01-08'), 5),
      IssueAddedToSprint.of(entry('change-2', 'issue-4', 'anna', '2027-01-07'), 3),
      IssueEstimateChangedInSprint.of(entry('change-1', 'issue-2', 'anna', '2027-01-06'), 2, 5),
    );

    const { sprint, burndown, scopeChanges } = await s.burndown(1);

    expect(sprint.number).toBe(1);
    expect(
      scopeChanges.map(({ date, change, issue, actor }) => [
        date.toString(),
        change.kind,
        issue.number,
        change.pointsBefore,
        change.pointsAfter,
        actor?.name ?? null,
      ]),
    ).toEqual([
      ['2027-01-06', 'estimate_changed', 2, 2, 5, 'Анна'],
      ['2027-01-07', 'added', 4, null, 3, 'Анна'],
      ['2027-01-08', 'removed', 1, 5, null, null],
    ]);
    expect(burndown.days.slice(0, 5).map((day) => day.remaining)).toEqual([20, 20, 23, 26, 21]);
  });

  it('takes the done days of the issues from their status histories', async () => {
    const s = await aWeek();
    s.issues.historyOf({
      issueId: 'issue-1',
      done: true,
      changes: [{ at: new Date('2027-01-05T07:00:00Z'), wasDone: false, isDone: true }],
    });

    const { burndown } = await s.burndown(1);

    expect(burndown.start.remaining).toBe(20);
    expect(burndown.days.slice(0, 2).map((day) => day.remaining)).toEqual([20, 15]);
  });

  /** Every read of the history of a sprint that the use case made. */
  const historyReads = (s: ReturnType<typeof setup>) => [...s.scope.reads, ...s.issues.calls];

  it('refuses a planned sprint', async () => {
    const s = setup();
    await s.sprints.add(aSprint({ number: 2 }));

    await expect(s.burndown(2)).rejects.toThrow(SprintNotStartedError);
  });

  it('refuses a number that the project does not have', async () => {
    const s = await aWeek();

    await expect(s.burndown(99)).rejects.toThrow(SprintNotFoundError);
  });

  it('refuses a sprint of 367 days before it reads the history', async () => {
    const s = setup();
    await s.sprints.add(
      aSprint({
        number: 1,
        status: SprintStatuses.Active,
        startDate: '2027-01-01',
        endDate: '2028-01-02',
        startedAt: new Date('2027-01-01T07:00:00Z'),
      }),
    );

    await expect(s.burndown(1)).rejects.toThrow(SprintTooLongForBurndownError);
    expect(historyReads(s)).toEqual([]);
  });
});
