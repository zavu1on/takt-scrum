import { describe, expect, it } from 'vitest';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { aSprint } from '../../testing/sprint.factory.js';
import { GetProjectVelocityUseCase } from './get-project-velocity.use-case.js';

describe('GetProjectVelocityUseCase', () => {
  const completed = async (
    sprints: InMemorySprintRepository,
    number: number,
    points: number | null,
    projectId = 'project-1',
  ) => {
    await sprints.add(
      aSprint({
        number,
        projectId,
        id: `s-${projectId}-${number}`,
        status: SprintStatuses.Completed,
      }),
    );
    sprints.recordCompletion(`s-${projectId}-${number}`, points, new Date(2027, 0, number));
  };

  it('averages the three latest of four completed sprints', async () => {
    const sprints = new InMemorySprintRepository();
    for (const [number, points] of [
      [1, 10],
      [2, 20],
      [3, 21],
      [4, 22],
    ] as const) {
      await completed(sprints, number, points);
    }
    const velocity = await new GetProjectVelocityUseCase(sprints).execute({
      projectId: 'project-1',
    });
    expect(velocity).toBe(21);
  });

  it('is empty without completed sprints', async () => {
    const sprints = new InMemorySprintRepository();
    await sprints.add(aSprint({ number: 1 }));
    const velocity = await new GetProjectVelocityUseCase(sprints).execute({
      projectId: 'project-1',
    });
    expect(velocity).toBeNull();
  });

  it('ignores completed sprints of other projects', async () => {
    const sprints = new InMemorySprintRepository();
    await completed(sprints, 1, 40, 'project-2');
    const velocity = await new GetProjectVelocityUseCase(sprints).execute({
      projectId: 'project-1',
    });
    expect(velocity).toBeNull();
  });

  it('counts a sprint without completed points as zero', async () => {
    const sprints = new InMemorySprintRepository();
    await completed(sprints, 1, 30);
    await completed(sprints, 2, null);
    const velocity = await new GetProjectVelocityUseCase(sprints).execute({
      projectId: 'project-1',
    });
    expect(velocity).toBe(15);
  });
});
