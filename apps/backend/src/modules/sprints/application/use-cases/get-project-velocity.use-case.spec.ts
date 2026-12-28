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
    { projectId = 'project-1', completedAt = new Date(2027, 0, number) } = {},
  ) => {
    await sprints.add(
      aSprint({
        number,
        projectId,
        id: `s-${projectId}-${number}`,
        status: SprintStatuses.Completed,
        completedPoints: points,
        completedAt,
      }),
    );
  };

  const velocityOf = (sprints: InMemorySprintRepository) =>
    new GetProjectVelocityUseCase(sprints).execute({ projectId: 'project-1' });

  it('averages the three latest of four completed sprints', async () => {
    const sprints = new InMemorySprintRepository();
    await completed(sprints, 1, 10);
    await completed(sprints, 2, 20);
    await completed(sprints, 3, 21);
    await completed(sprints, 4, 22);

    expect(await velocityOf(sprints)).toMatchObject({ average: 21, sprintCount: 3 });
  });

  it('takes the latest sprints by completion time, not by number', async () => {
    const sprints = new InMemorySprintRepository();
    await completed(sprints, 1, 40, { completedAt: new Date('2027-03-01T12:00:00Z') });
    await completed(sprints, 2, 10, { completedAt: new Date('2027-01-01T12:00:00Z') });
    await completed(sprints, 3, 20, { completedAt: new Date('2027-02-01T12:00:00Z') });
    await completed(sprints, 4, 30, { completedAt: new Date('2027-02-02T12:00:00Z') });

    expect(await velocityOf(sprints)).toMatchObject({ average: 30, sprintCount: 3 });
  });

  it('takes the higher number as the later one when the completion times are equal', async () => {
    const sprints = new InMemorySprintRepository();
    const completedAt = new Date('2027-02-01T12:00:00Z');
    for (const [number, points] of [
      [1, 100],
      [2, 20],
      [3, 21],
      [4, 22],
    ] as const) {
      await completed(sprints, number, points, { completedAt });
    }

    expect(await velocityOf(sprints)).toMatchObject({ average: 21, sprintCount: 3 });
  });

  it('counts the single completed sprint', async () => {
    const sprints = new InMemorySprintRepository();
    await completed(sprints, 1, 20);

    expect(await velocityOf(sprints)).toMatchObject({ average: 20, sprintCount: 1 });
  });

  it('is empty without completed sprints', async () => {
    const sprints = new InMemorySprintRepository();
    await sprints.add(aSprint({ number: 1 }));

    expect(await velocityOf(sprints)).toMatchObject({ average: null, sprintCount: 0 });
  });

  it('ignores completed sprints of other projects', async () => {
    const sprints = new InMemorySprintRepository();
    await completed(sprints, 1, 40, { projectId: 'project-2' });

    expect(await velocityOf(sprints)).toMatchObject({ average: null, sprintCount: 0 });
  });

  it('counts a sprint without completed points as zero', async () => {
    const sprints = new InMemorySprintRepository();
    await completed(sprints, 1, 30);
    await completed(sprints, 2, null);

    expect(await velocityOf(sprints)).toMatchObject({ average: 15, sprintCount: 2 });
  });
});
