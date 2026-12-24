import { beforeEach, describe, expect, it } from 'vitest';
import { SprintScopeChangeKinds } from '../../domain/sprint-scope-change.js';
import { SprintScopeItem } from '../../domain/sprint-scope-item.js';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import { SprintNotActiveError, SprintNotFoundError } from '../../domain/sprints.errors.js';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { InMemorySprintScopeRepository } from '../../testing/in-memory-sprint-scope.repository.js';
import { aSprint } from '../../testing/sprint.factory.js';
import { AddIssueToSprintScopeUseCase } from './add-issue-to-sprint-scope.use-case.js';

describe('AddIssueToSprintScopeUseCase', () => {
  const at = new Date('2027-01-06T10:00:00Z');
  let sprints: InMemorySprintRepository;
  let scope: InMemorySprintScopeRepository;
  let useCase: AddIssueToSprintScopeUseCase;

  const add = (points: number | null = 5, sprintId = 'sprint-1') =>
    useCase.execute({
      organizationId: 'org-1',
      projectId: 'project-1',
      sprintId,
      issueId: 'issue-1',
      points,
      actorUserId: 'user-1',
      at,
    });

  beforeEach(async () => {
    sprints = new InMemorySprintRepository();
    scope = new InMemorySprintScopeRepository();
    useCase = new AddIssueToSprintScopeUseCase(sprints, scope);
    await sprints.add(aSprint({ number: 1, status: SprintStatuses.Active }));
  });

  it('stores a record that is not committed and logs the addition with the current estimate', async () => {
    await add(5);

    const [item] = scope.items;
    expect(item).toMatchObject({
      sprintId: 'sprint-1',
      issueId: 'issue-1',
      organizationId: 'org-1',
      addedAt: at,
      committed: false,
      pointsAtAdd: 5,
      removedAt: null,
    });
    expect(scope.changes).toHaveLength(1);
    expect(scope.changes[0]).toMatchObject({
      kind: SprintScopeChangeKinds.Added,
      sprintId: 'sprint-1',
      issueId: 'issue-1',
      actorId: 'user-1',
      occurredAt: at,
      pointsBefore: null,
      pointsAfter: 5,
    });
  });

  it('logs the addition of an issue without an estimate with an empty estimate', async () => {
    await add(null);

    expect(scope.items[0]?.pointsAtAdd).toBeNull();
    expect(scope.changes[0]).toMatchObject({
      kind: SprintScopeChangeKinds.Added,
      pointsAfter: null,
    });
  });

  it('reuses the removed record, keeps its first addition and logs the return with the current estimate', async () => {
    const first = new Date('2027-01-04T09:00:00Z');
    const removed = SprintScopeItem.addAfterStart({
      sprintId: 'sprint-1',
      issueId: 'issue-1',
      organizationId: 'org-1',
      points: 3,
      at: first,
    });
    removed.remove(new Date('2027-01-05T09:00:00Z'));
    await scope.save(removed);

    await add(8);

    expect(scope.items).toHaveLength(1);
    expect(scope.items[0]).toMatchObject({
      addedAt: first,
      pointsAtAdd: 3,
      committed: false,
      removedAt: null,
      outcome: null,
    });
    expect(scope.changes[0]).toMatchObject({ kind: SprintScopeChangeKinds.Added, pointsAfter: 8 });
  });

  it('rejects a sprint that is not active', async () => {
    await sprints.add(aSprint({ number: 2, status: SprintStatuses.Planned }));

    await expect(add(5, 'sprint-2')).rejects.toBeInstanceOf(SprintNotActiveError);
    expect(scope.items).toHaveLength(0);
    expect(scope.changes).toHaveLength(0);
  });

  it('rejects a sprint the project does not have', async () => {
    await expect(add(5, 'sprint-9')).rejects.toBeInstanceOf(SprintNotFoundError);
  });
});
