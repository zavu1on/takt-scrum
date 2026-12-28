import { describe, expect, it } from 'vitest';
import {
  IssueAddedToSprint,
  IssueEstimateChangedInSprint,
  IssueRemovedFromSprint,
  type SprintScopeChangeBase,
} from '../../domain/sprint-scope-change.js';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import { SprintScopeItem, SprintScopeOutcomes } from '../../domain/sprint-scope-item.js';
import { SprintNotFoundError } from '../../domain/sprints.errors.js';
import { FakeSprintIssues } from '../../testing/fake-sprint-issues.js';
import { FakeSprintUserDirectory } from '../../testing/fake-sprint-user-directory.js';
import { InMemorySprintScopeRepository } from '../../testing/in-memory-sprint-scope.repository.js';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { aSprint } from '../../testing/sprint.factory.js';
import { SprintIssuesGateway } from '../sprint-issues-gateway.js';
import { SprintScopeLogReader } from '../sprint-scope-log-reader.js';
import { GetProjectVelocityUseCase } from './get-project-velocity.use-case.js';
import { GetSprintOverviewUseCase } from './get-sprint-overview.use-case.js';

/** The use case on in-memory adapters. */
const setup = () => {
  const sprints = new InMemorySprintRepository();
  const issues = new FakeSprintIssues();
  const gateway = new SprintIssuesGateway();
  gateway.bind(issues);
  const scope = new InMemorySprintScopeRepository();
  const users = new FakeSprintUserDirectory();
  users.add({ userId: 'anna', name: 'Анна', avatarUrl: null });
  users.add({ userId: 'boris', name: 'Борис', avatarUrl: 'https://cdn/boris.webp' });
  const useCase = new GetSprintOverviewUseCase(
    sprints,
    new GetProjectVelocityUseCase(sprints),
    gateway,
    new SprintScopeLogReader(scope, gateway, users),
    scope,
  );
  const overview = (number: number) => useCase.execute({ projectId: 'project-1', number });
  return { sprints, issues, scope, overview };
};

/** A log entry of `sprint-1` at a time of 6 January 2027. */
const entry = (
  id: string,
  issueId: string,
  actorId: string,
  time: string,
): SprintScopeChangeBase => ({
  id,
  organizationId: 'org-1',
  sprintId: 'sprint-1',
  issueId,
  actorId,
  occurredAt: new Date(`2027-01-06T${time}:00Z`),
});

/**
 * «Обычный спринт», completed: `TKT-4` added, `TKT-2` re-estimated from 3 to 5, `TKT-3` removed.
 * The records are saved out of the order of the numbers.
 */
const completeOrdinarySprint = async (s: ReturnType<typeof setup>) => {
  await s.sprints.add(
    aSprint({
      number: 1,
      status: SprintStatuses.Completed,
      committedPoints: 10,
      completedPoints: 5,
    }),
  );
  for (const [number, committed, pointsAtAdd, outcome] of [
    [4, false, 3, SprintScopeOutcomes.CarriedOver],
    [2, true, 3, SprintScopeOutcomes.CarriedOver],
    [3, true, 2, SprintScopeOutcomes.Removed],
    [1, true, 5, SprintScopeOutcomes.Done],
  ] as const) {
    s.issues.refOf({ id: `issue-${number}`, number, title: `Задача ${number}`, deleted: false });
    await s.scope.save(
      SprintScopeItem.restore({
        sprintId: 'sprint-1',
        organizationId: 'org-1',
        issueId: `issue-${number}`,
        addedAt: new Date('2027-01-04T09:00:00Z'),
        removedAt:
          outcome === SprintScopeOutcomes.Removed ? new Date('2027-01-06T12:00:00Z') : null,
        committed,
        pointsAtAdd,
        outcome,
      }),
    );
  }
  await s.scope.append(IssueAddedToSprint.of(entry('c1', 'issue-4', 'anna', '10:00'), 3));
  await s.scope.append(
    IssueEstimateChangedInSprint.of(entry('c2', 'issue-2', 'anna', '11:00'), 3, 5),
  );
  await s.scope.append(IssueRemovedFromSprint.of(entry('c3', 'issue-3', 'anna', '12:00'), 2));
};

describe('GetSprintOverviewUseCase', () => {
  it('returns an active sprint with its commitment, no completed points and the progress', async () => {
    const s = setup();
    await s.sprints.add(
      aSprint({
        number: 1,
        status: SprintStatuses.Active,
        goal: 'Запустить онбординг',
        committedPoints: 8,
      }),
    );
    s.issues.progressOf('sprint-1', [
      { storyPoints: 5, done: true },
      { storyPoints: 3, done: false },
      { storyPoints: null, done: false },
    ]);

    const result = await s.overview(1);

    expect(result.sprint).toMatchObject({
      number: 1,
      status: 'active',
      committedPoints: 8,
      completedPoints: null,
    });
    expect(result.sprint.goal?.value).toBe('Запустить онбординг');
    expect(result.sprint.period.start.toString()).toBe('2027-01-04');
    expect(result.sprint.period.end.toString()).toBe('2027-01-17');
    expect(result.progress).toMatchObject({
      issues: 3,
      doneIssues: 1,
      points: 8,
      donePoints: 5,
      unestimatedIssues: 1,
    });
  });

  it('does not know a number that only another project has', async () => {
    const s = setup();
    await s.sprints.add(aSprint({ number: 1 }));
    await s.sprints.add(aSprint({ id: 'web-2', number: 2, projectId: 'project-2' }));

    await expect(s.overview(2)).rejects.toThrow(SprintNotFoundError);
  });

  it('returns a planned sprint with the velocity of the completed ones and a zero progress', async () => {
    const s = setup();
    for (const [number, points] of [
      [1, 20],
      [3, 21],
      [4, 22],
    ] as const) {
      await s.sprints.add(
        aSprint({
          number,
          status: SprintStatuses.Completed,
          completedPoints: points,
          completedAt: new Date(Date.UTC(2026, number, 1)),
        }),
      );
    }
    await s.sprints.add(aSprint({ number: 2 }));

    const result = await s.overview(2);

    expect(result.sprint).toMatchObject({
      status: 'planned',
      goal: null,
      committedPoints: null,
    });
    expect(result.velocity).toBe(21);
    expect(result.velocitySprints).toBe(3);
    expect(result.progress).toMatchObject({
      issues: 0,
      doneIssues: 0,
      points: 0,
      donePoints: 0,
      unestimatedIssues: 0,
    });
    expect(result.scopeChanges).toEqual([]);
  });

  it('returns no velocity and zero sprints in it before the first completion', async () => {
    const s = setup();
    await s.sprints.add(aSprint({ number: 1 }));

    const result = await s.overview(1);

    expect(result.velocity).toBeNull();
    expect(result.velocitySprints).toBe(0);
  });

  it('returns a completed sprint with its commitment and completed points and no progress', async () => {
    const s = setup();
    await s.sprints.add(
      aSprint({
        number: 1,
        status: SprintStatuses.Completed,
        committedPoints: 8,
        completedPoints: 5,
      }),
    );
    s.issues.progressOf('sprint-1', [{ storyPoints: 5, done: true }]);

    const result = await s.overview(1);

    expect(result.sprint).toMatchObject({
      status: 'completed',
      committedPoints: 8,
      completedPoints: 5,
    });
    expect(result.progress).toBeNull();
  });

  it('lists the three kinds of scope changes from the newest to the oldest with their authors', async () => {
    const s = setup();
    await s.sprints.add(aSprint({ number: 1, status: SprintStatuses.Active }));
    s.issues.refOf({ id: 'issue-1', number: 1, title: 'Первая', deleted: false });
    s.issues.refOf({ id: 'issue-2', number: 2, title: 'Вторая', deleted: false });
    s.issues.refOf({ id: 'issue-3', number: 3, title: 'Третья', deleted: false });
    await s.scope.append(IssueAddedToSprint.of(entry('c1', 'issue-3', 'anna', '10:00'), 3));
    await s.scope.append(
      IssueEstimateChangedInSprint.of(entry('c2', 'issue-2', 'boris', '11:00'), 3, 5),
    );
    await s.scope.append(IssueRemovedFromSprint.of(entry('c3', 'issue-1', 'anna', '12:00'), 5));

    const { scopeChanges } = await s.overview(1);

    expect(
      scopeChanges.map(({ change, issue, actor }) => [
        change.kind,
        issue.number,
        change.pointsBefore,
        change.pointsAfter,
        actor?.name,
      ]),
    ).toEqual([
      ['removed', 1, 5, null, 'Анна'],
      ['estimate_changed', 2, 3, 5, 'Борис'],
      ['added', 3, null, 3, 'Анна'],
    ]);
  });

  it('keeps the entry of a deleted issue with its title and marks the issue as deleted', async () => {
    const s = setup();
    await s.sprints.add(aSprint({ number: 1, status: SprintStatuses.Active }));
    s.issues.refOf({ id: 'issue-2', number: 2, title: 'Вторая', deleted: true });
    await s.scope.append(IssueRemovedFromSprint.of(entry('c1', 'issue-2', 'anna', '10:00'), 3));

    const { scopeChanges } = await s.overview(1);

    expect(scopeChanges.map((item) => item.issue)).toEqual([
      { id: 'issue-2', number: 2, title: 'Вторая', deleted: true },
    ]);
  });

  it('keeps the entry of a deleted author without the author', async () => {
    const s = setup();
    await s.sprints.add(aSprint({ number: 1, status: SprintStatuses.Active }));
    s.issues.refOf({ id: 'issue-3', number: 3, title: 'Третья', deleted: false });
    await s.scope.append(IssueAddedToSprint.of(entry('c1', 'issue-3', 'gone', '10:00'), 3));

    const { scopeChanges } = await s.overview(1);

    expect(scopeChanges).toHaveLength(1);
    expect(scopeChanges[0]?.actor).toBeNull();
  });

  it('returns the report of a completed sprint with its issues by number', async () => {
    const s = setup();
    await completeOrdinarySprint(s);

    const { report } = await s.overview(1);

    expect(report?.points).toEqual({
      committed: 10,
      added: 3,
      estimateChange: 2,
      completed: 5,
      carriedOver: 8,
      removed: 2,
    });
    expect(report?.issues.map(({ issue }) => [issue.number, issue.title])).toEqual([
      [1, 'Задача 1'],
      [2, 'Задача 2'],
      [3, 'Задача 3'],
      [4, 'Задача 4'],
    ]);
    expect(report?.issues[1]).toMatchObject({
      committed: true,
      outcome: 'carried_over',
      firstPoints: 3,
      lastPoints: 5,
    });
  });

  it.each([SprintStatuses.Active, SprintStatuses.Planned])(
    'returns no report and reads no records for a %s sprint',
    async (status) => {
      const s = setup();
      await s.sprints.add(aSprint({ number: 1, status }));

      const result = await s.overview(1);

      expect(result.report).toBeNull();
      expect(s.scope.reads).not.toContain('listItems');
    },
  );

  it('returns the report of a sprint completed before the final Pulse was stored', async () => {
    const s = setup();
    await completeOrdinarySprint(s);

    const result = await s.overview(1);

    expect(result.sprint.finalPulse).toBeNull();
    expect(result.report?.points).toEqual({
      committed: 10,
      added: 3,
      estimateChange: 2,
      completed: 5,
      carriedOver: 8,
      removed: 2,
    });
  });

  it('orders the issues of the report by number, not by key text', async () => {
    const s = setup();
    await s.sprints.add(aSprint({ number: 1, status: SprintStatuses.Completed }));
    for (const number of [10, 9]) {
      s.issues.refOf({ id: `issue-${number}`, number, title: 'Задача', deleted: false });
      await s.scope.save(
        SprintScopeItem.restore({
          sprintId: 'sprint-1',
          organizationId: 'org-1',
          issueId: `issue-${number}`,
          addedAt: new Date('2027-01-04T09:00:00Z'),
          removedAt: null,
          committed: true,
          pointsAtAdd: 1,
          outcome: SprintScopeOutcomes.Done,
        }),
      );
    }

    const { report } = await s.overview(1);

    expect(report?.issues.map(({ issue }) => issue.number)).toEqual([9, 10]);
  });
});
