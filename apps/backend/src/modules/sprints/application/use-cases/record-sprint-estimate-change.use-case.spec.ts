import { beforeEach, describe, expect, it } from 'vitest';
import { SprintScopeChangeKinds } from '../../domain/sprint-scope-change.js';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import { SprintNotActiveError, SprintNotFoundError } from '../../domain/sprints.errors.js';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { InMemorySprintScopeRepository } from '../../testing/in-memory-sprint-scope.repository.js';
import { aSprint } from '../../testing/sprint.factory.js';
import { RecordSprintEstimateChangeUseCase } from './record-sprint-estimate-change.use-case.js';

describe('RecordSprintEstimateChangeUseCase', () => {
  const at = new Date('2027-01-07T10:00:00Z');
  let sprints: InMemorySprintRepository;
  let scope: InMemorySprintScopeRepository;
  let useCase: RecordSprintEstimateChangeUseCase;

  const record = (from: number | null, to: number | null, sprintId = 'sprint-1') =>
    useCase.execute({
      organizationId: 'org-1',
      projectId: 'project-1',
      sprintId,
      issueId: 'issue-1',
      from,
      to,
      actorUserId: 'user-1',
      at,
    });

  beforeEach(async () => {
    sprints = new InMemorySprintRepository();
    scope = new InMemorySprintScopeRepository();
    useCase = new RecordSprintEstimateChangeUseCase(sprints, scope);
    await sprints.add(aSprint({ number: 1, status: SprintStatuses.Active }));
  });

  it('logs the old and the new estimate with the author and the time', async () => {
    await record(3, 8);

    expect(scope.changes).toHaveLength(1);
    expect(scope.changes[0]).toMatchObject({
      kind: SprintScopeChangeKinds.EstimateChanged,
      sprintId: 'sprint-1',
      issueId: 'issue-1',
      actorId: 'user-1',
      occurredAt: at,
      pointsBefore: 3,
      pointsAfter: 8,
    });
  });

  it('logs the removal of an estimate with an empty new estimate', async () => {
    await record(5, null);

    expect(scope.changes[0]).toMatchObject({ pointsBefore: 5, pointsAfter: null });
  });

  it('does not touch the scope records', async () => {
    await record(3, 8);

    expect(scope.items).toHaveLength(0);
  });

  it('rejects a sprint that is not active', async () => {
    await sprints.add(aSprint({ number: 2, status: SprintStatuses.Planned }));

    await expect(record(3, 8, 'sprint-2')).rejects.toBeInstanceOf(SprintNotActiveError);
    expect(scope.changes).toHaveLength(0);
  });

  it('rejects a sprint the project does not have', async () => {
    await expect(record(3, 8, 'sprint-9')).rejects.toBeInstanceOf(SprintNotFoundError);
  });
});
