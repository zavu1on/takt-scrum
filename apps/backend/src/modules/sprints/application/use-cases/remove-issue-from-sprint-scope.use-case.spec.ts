import { beforeEach, describe, expect, it } from 'vitest';
import { SprintScopeChangeKinds } from '../../domain/sprint-scope-change.js';
import { SprintScopeItem, SprintScopeOutcomes } from '../../domain/sprint-scope-item.js';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import {
  IssueNotInSprintScopeError,
  SprintNotActiveError,
  SprintNotFoundError,
} from '../../domain/sprints.errors.js';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { InMemorySprintScopeRepository } from '../../testing/in-memory-sprint-scope.repository.js';
import { aSprint } from '../../testing/sprint.factory.js';
import { RemoveIssueFromSprintScopeUseCase } from './remove-issue-from-sprint-scope.use-case.js';

describe('RemoveIssueFromSprintScopeUseCase', () => {
  const at = new Date('2027-01-07T10:00:00Z');
  let sprints: InMemorySprintRepository;
  let scope: InMemorySprintScopeRepository;
  let useCase: RemoveIssueFromSprintScopeUseCase;

  const remove = (points: number | null = 8, sprintId = 'sprint-1') =>
    useCase.execute({
      organizationId: 'org-1',
      projectId: 'project-1',
      sprintId,
      issueId: 'issue-1',
      points,
      actorUserId: 'user-1',
      at,
    });

  const aCommittedItem = () =>
    SprintScopeItem.restore({
      sprintId: 'sprint-1',
      issueId: 'issue-1',
      organizationId: 'org-1',
      addedAt: new Date('2027-01-04T09:00:00Z'),
      removedAt: null,
      committed: true,
      pointsAtAdd: 3,
      outcome: null,
    });

  beforeEach(async () => {
    sprints = new InMemorySprintRepository();
    scope = new InMemorySprintScopeRepository();
    useCase = new RemoveIssueFromSprintScopeUseCase(sprints, scope);
    await sprints.add(aSprint({ number: 1, status: SprintStatuses.Active }));
    await scope.save(aCommittedItem());
  });

  it('marks the record removed and logs the removal with the current estimate', async () => {
    await remove(8);

    expect(scope.items[0]).toMatchObject({ removedAt: at, outcome: SprintScopeOutcomes.Removed });
    expect(scope.changes).toHaveLength(1);
    expect(scope.changes[0]).toMatchObject({
      kind: SprintScopeChangeKinds.Removed,
      actorId: 'user-1',
      occurredAt: at,
      pointsBefore: 8,
      pointsAfter: null,
    });
  });

  it('rejects an issue that has no record in the sprint', async () => {
    scope.items.length = 0;

    await expect(remove()).rejects.toBeInstanceOf(IssueNotInSprintScopeError);
    expect(scope.changes).toHaveLength(0);
  });

  it('rejects an issue that is already removed', async () => {
    await remove();

    await expect(remove()).rejects.toBeInstanceOf(IssueNotInSprintScopeError);
    expect(scope.changes).toHaveLength(1);
  });

  it('rejects a sprint that is not active', async () => {
    await sprints.add(aSprint({ number: 2, status: SprintStatuses.Planned }));

    await expect(remove(8, 'sprint-2')).rejects.toBeInstanceOf(SprintNotActiveError);
  });

  it('rejects a sprint the project does not have', async () => {
    await expect(remove(8, 'sprint-9')).rejects.toBeInstanceOf(SprintNotFoundError);
  });
});
