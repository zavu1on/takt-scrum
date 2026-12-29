import { describe, expect, it } from 'vitest';
import { SprintScopeItem } from '../../domain/sprint-scope-item.js';
import { InMemorySprintScopeRepository } from '../../testing/in-memory-sprint-scope.repository.js';
import { ListSprintStaysUseCase } from './list-sprint-stays.use-case.js';

const STARTED_AT = new Date('2027-01-04T07:00:00Z');
const COMPLETED_AT = new Date('2027-01-15T12:00:00Z');

describe('ListSprintStaysUseCase', () => {
  it('gives when the issues of the sprint were in it', async () => {
    const scope = new InMemorySprintScopeRepository();
    await scope.save(
      SprintScopeItem.restore({
        sprintId: 'sprint-1',
        issueId: 'issue-1',
        organizationId: 'org-1',
        addedAt: STARTED_AT,
        removedAt: null,
        committed: true,
        pointsAtAdd: null,
        outcome: null,
      }),
    );

    const stays = await new ListSprintStaysUseCase(scope).execute({
      sprintId: 'sprint-1',
      startedAt: STARTED_AT,
      completedAt: COMPLETED_AT,
    });

    expect(stays).toEqual([{ issueId: 'issue-1', from: STARTED_AT, to: COMPLETED_AT }]);
  });
});
