import { beforeEach, describe, expect, it } from 'vitest';
import { IssueRemovedFromSprint } from '../../domain/sprint-scope-change.js';
import { SprintScopeItem } from '../../domain/sprint-scope-item.js';
import { InMemorySprintScopeRepository } from '../../testing/in-memory-sprint-scope.repository.js';
import { GetSprintScopeUseCase } from './get-sprint-scope.use-case.js';

describe('GetSprintScopeUseCase', () => {
  let scope: InMemorySprintScopeRepository;
  let getScope: GetSprintScopeUseCase;

  const at = new Date('2027-01-06T10:00:00Z');
  const committed = (issueId: string, sprintId = 'sprint-1') =>
    SprintScopeItem.restore({
      sprintId,
      issueId,
      organizationId: 'org-1',
      addedAt: new Date('2027-01-04T09:00:00Z'),
      removedAt: null,
      committed: true,
      pointsAtAdd: null,
      outcome: null,
    });

  beforeEach(() => {
    scope = new InMemorySprintScopeRepository();
    getScope = new GetSprintScopeUseCase(scope);
  });

  it('counts a removed issue of the commitment and not an issue added after the start', async () => {
    const removed = committed('issue-1');
    removed.remove(at);
    await scope.save(removed);
    await scope.save(committed('issue-2'));
    await scope.save(committed('issue-9', 'sprint-2'));
    await scope.save(
      SprintScopeItem.addAfterStart({
        sprintId: 'sprint-1',
        issueId: 'issue-3',
        organizationId: 'org-1',
        points: 3,
        at,
      }),
    );

    expect((await getScope.execute({ sprintId: 'sprint-1' })).committedIssueCount).toBe(2);
  });

  it('gives the log of the sprint', async () => {
    const change = IssueRemovedFromSprint.of(
      {
        id: 'change-1',
        organizationId: 'org-1',
        sprintId: 'sprint-1',
        issueId: 'issue-1',
        actorId: 'user-1',
        occurredAt: at,
      },
      5,
    );
    await scope.append(change);

    expect((await getScope.execute({ sprintId: 'sprint-1' })).changes).toEqual([change]);
  });
});
