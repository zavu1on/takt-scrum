import { describe, expect, it } from 'vitest';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { aSprint } from '../../testing/sprint.factory.js';
import { ListAllActiveSprintsUseCase } from './list-all-active-sprints.use-case.js';

describe('ListAllActiveSprintsUseCase', () => {
  it('returns the active sprints of every organization', async () => {
    const sprints = new InMemorySprintRepository();
    const { Active, Planned, Completed } = SprintStatuses;
    for (const [id, organizationId, status] of [
      ['acme-active', 'acme', Active],
      ['acme-planned', 'acme', Planned],
      ['beta-done', 'beta', Completed],
      ['beta-active', 'beta', Active],
    ] as const) {
      await sprints.add(aSprint({ id, organizationId, status }));
    }

    const listed = await new ListAllActiveSprintsUseCase(sprints).execute();

    expect(listed.map((sprint) => sprint.id).toSorted()).toEqual(['acme-active', 'beta-active']);
  });
});
