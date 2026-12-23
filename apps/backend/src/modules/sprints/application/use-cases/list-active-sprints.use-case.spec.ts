import { describe, expect, it } from 'vitest';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { aSprint } from '../../testing/sprint.factory.js';
import { ListActiveSprintsUseCase } from './list-active-sprints.use-case.js';

const setup = () => {
  const sprints = new InMemorySprintRepository();
  const useCase = new ListActiveSprintsUseCase(sprints);
  return { sprints, useCase };
};

describe('ListActiveSprintsUseCase', () => {
  it('returns only the active sprints of the listed projects', async () => {
    const { sprints, useCase } = setup();
    const { Active, Planned, Completed } = SprintStatuses;
    for (const [id, projectId, status] of [
      ['tkt-done', 'tkt', Completed],
      ['tkt-active', 'tkt', Active],
      ['tkt-planned', 'tkt', Planned],
      ['web-active', 'web', Active],
      ['other-active', 'other', Active],
    ] as const) {
      await sprints.add(aSprint({ id, projectId, status }));
    }

    const listed = await useCase.execute({ projectIds: ['tkt', 'web'] });

    expect(listed.map((sprint) => sprint.id).toSorted()).toEqual(['tkt-active', 'web-active']);
  });

  it('returns no sprints for an empty list of projects', async () => {
    const { sprints, useCase } = setup();
    await sprints.add(aSprint({ status: SprintStatuses.Active }));

    expect(await useCase.execute({ projectIds: [] })).toEqual([]);
  });
});
