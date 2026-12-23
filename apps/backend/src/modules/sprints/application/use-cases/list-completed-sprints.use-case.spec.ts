import { describe, expect, it } from 'vitest';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { aSprint } from '../../testing/sprint.factory.js';
import { ListCompletedSprintsUseCase } from './list-completed-sprints.use-case.js';

describe('ListCompletedSprintsUseCase', () => {
  const list = (sprints: InMemorySprintRepository) =>
    new ListCompletedSprintsUseCase(sprints).execute({ projectId: 'project-1' });

  it('returns a completed sprint with its goal, dates, commitment and completed points', async () => {
    const sprints = new InMemorySprintRepository();
    await sprints.add(
      aSprint({
        number: 1,
        status: SprintStatuses.Completed,
        goal: 'Запустить онбординг',
        startDate: '2027-01-04',
        endDate: '2027-01-17',
        committedPoints: 8,
        completedPoints: 5,
        completedAt: new Date('2027-01-17T12:00:00Z'),
      }),
    );

    const [listed, ...rest] = await list(sprints);

    expect(rest).toEqual([]);
    expect(listed?.name.value).toBe('Спринт 1');
    expect(listed?.status).toBe('completed');
    expect(listed?.goal?.value).toBe('Запустить онбординг');
    expect(listed?.period.start.toString()).toBe('2027-01-04');
    expect(listed?.period.end.toString()).toBe('2027-01-17');
    expect(listed?.committedPoints).toBe(8);
    expect(listed?.completedPoints).toBe(5);
  });

  const completed = (sprints: InMemorySprintRepository, number: number, completedAt: string) =>
    sprints.add(
      aSprint({ number, status: SprintStatuses.Completed, completedAt: new Date(completedAt) }),
    );

  it('orders sprints by completion time, not by number', async () => {
    const sprints = new InMemorySprintRepository();
    await completed(sprints, 2, '2027-02-01T12:00:00Z');
    await completed(sprints, 1, '2027-03-01T12:00:00Z');

    expect((await list(sprints)).map((sprint) => sprint.number)).toEqual([1, 2]);
  });

  it('puts the higher number first when two sprints were completed at the same time', async () => {
    const sprints = new InMemorySprintRepository();
    await completed(sprints, 1, '2027-02-01T12:00:00Z');
    await completed(sprints, 2, '2027-02-01T12:00:00Z');

    expect((await list(sprints)).map((sprint) => sprint.number)).toEqual([2, 1]);
  });

  it('leaves out the active and the planned sprints', async () => {
    const sprints = new InMemorySprintRepository();
    await completed(sprints, 1, '2027-01-17T12:00:00Z');
    await sprints.add(aSprint({ number: 2, status: SprintStatuses.Active }));
    await sprints.add(aSprint({ number: 3 }));

    expect((await list(sprints)).map((sprint) => sprint.number)).toEqual([1]);
  });

  it('is empty when the project has only a planned sprint', async () => {
    const sprints = new InMemorySprintRepository();
    await sprints.add(aSprint({ number: 1 }));

    expect(await list(sprints)).toEqual([]);
  });

  it('leaves out completed sprints of other projects', async () => {
    const sprints = new InMemorySprintRepository();
    await completed(sprints, 1, '2027-01-17T12:00:00Z');
    await sprints.add(
      aSprint({ number: 1, id: 'web-1', projectId: 'project-2', status: SprintStatuses.Completed }),
    );

    expect((await list(sprints)).map((sprint) => sprint.id)).toEqual(['sprint-1']);
  });
});
