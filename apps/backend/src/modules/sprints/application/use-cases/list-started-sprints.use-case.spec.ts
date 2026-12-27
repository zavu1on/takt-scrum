import { describe, expect, it } from 'vitest';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { aSprint } from '../../testing/sprint.factory.js';
import { ListStartedSprintsUseCase } from './list-started-sprints.use-case.js';

describe('ListStartedSprintsUseCase', () => {
  const list = (sprints: InMemorySprintRepository) =>
    new ListStartedSprintsUseCase(sprints).execute({ projectId: 'project-1' });

  const completed = (number: number, completedAt: string) =>
    aSprint({ number, status: SprintStatuses.Completed, completedAt: new Date(completedAt) });

  it('puts the active sprint first, then completed ones from the last completed to the first', async () => {
    const sprints = new InMemorySprintRepository();
    await sprints.add(completed(1, '2027-01-17T12:00:00Z'));
    await sprints.add(completed(2, '2027-01-31T12:00:00Z'));
    await sprints.add(aSprint({ number: 3, status: SprintStatuses.Active }));
    await sprints.add(aSprint({ number: 4 }));

    expect((await list(sprints)).map((sprint) => sprint.number)).toEqual([3, 2, 1]);
  });

  it('is empty when the project has only a planned sprint', async () => {
    const sprints = new InMemorySprintRepository();
    await sprints.add(aSprint({ number: 1 }));

    expect(await list(sprints)).toEqual([]);
  });

  it('leaves out the started sprints of other projects', async () => {
    const sprints = new InMemorySprintRepository();
    await sprints.add(aSprint({ number: 1, status: SprintStatuses.Active }));
    await sprints.add(
      aSprint({ id: 'web-1', projectId: 'project-2', status: SprintStatuses.Active }),
    );

    expect((await list(sprints)).map((sprint) => sprint.id)).toEqual(['sprint-1']);
  });
});
