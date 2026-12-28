import { describe, expect, it } from 'vitest';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { aSprint } from '../../testing/sprint.factory.js';
import { GetProjectVelocityUseCase } from './get-project-velocity.use-case.js';
import { GetVelocityReportUseCase } from './get-velocity-report.use-case.js';

interface CompletedOptions {
  committedPoints?: number | null;
  completedPoints?: number | null;
  completedAt?: Date;
}

const setup = () => {
  const sprints = new InMemorySprintRepository();
  const useCase = new GetVelocityReportUseCase(sprints);
  const completed = (number: number, options: CompletedOptions = {}) =>
    sprints.add(
      aSprint({
        number,
        status: SprintStatuses.Completed,
        completedAt: new Date(Date.UTC(2027, 0, number)),
        ...options,
      }),
    );
  /** The example "four sprints" of the spec. */
  const fourSprints = async () => {
    await completed(1, { committedPoints: 20, completedPoints: 10 });
    await completed(2, { committedPoints: 20, completedPoints: 20 });
    await completed(3, { committedPoints: 22, completedPoints: 21 });
    await completed(4, { committedPoints: 18, completedPoints: 22 });
  };
  const report = () => useCase.execute({ projectId: 'project-1' });
  const planningVelocity = () =>
    new GetProjectVelocityUseCase(sprints).execute({ projectId: 'project-1' });
  const numbers = async () => (await report()).sprints.map((sprint) => sprint.number);
  return { sprints, completed, fourSprints, report, planningVelocity, numbers };
};

describe('GetVelocityReportUseCase', () => {
  it('returns the completed sprints from the earliest to the latest with their average', async () => {
    const s = setup();
    await s.fourSprints();
    await s.sprints.add(aSprint({ number: 5, status: SprintStatuses.Active, committedPoints: 9 }));
    await s.sprints.add(aSprint({ number: 6 }));

    expect(await s.report()).toEqual({
      sprints: [
        { number: 1, name: 'Спринт 1', committedPoints: 20, completedPoints: 10 },
        { number: 2, name: 'Спринт 2', committedPoints: 20, completedPoints: 20 },
        { number: 3, name: 'Спринт 3', committedPoints: 22, completedPoints: 21 },
        { number: 4, name: 'Спринт 4', committedPoints: 18, completedPoints: 22 },
      ],
      average: 18.25,
    });
  });

  it('is empty when no sprint is completed', async () => {
    const s = setup();
    await s.sprints.add(aSprint({ number: 1, status: SprintStatuses.Active }));

    expect(await s.report()).toEqual({ sprints: [], average: null });
  });

  it('keeps the six latest of seven completed sprints', async () => {
    const s = setup();
    for (let number = 1; number <= 7; number += 1) {
      await s.completed(number, { committedPoints: number, completedPoints: number });
    }

    expect(await s.numbers()).toEqual([2, 3, 4, 5, 6, 7]);
    expect((await s.report()).average).toBe(4.5);
  });

  it('orders by completion time, not by sprint number', async () => {
    const s = setup();
    await s.completed(1, { completedAt: new Date('2027-03-01T12:00:00Z') });
    await s.completed(2, { completedAt: new Date('2027-02-01T12:00:00Z') });

    expect(await s.numbers()).toEqual([2, 1]);
  });

  it('puts the higher number later when two sprints were completed at the same time', async () => {
    const s = setup();
    const completedAt = new Date('2027-02-01T12:00:00Z');
    await s.completed(2, { completedAt });
    await s.completed(1, { completedAt });

    expect(await s.numbers()).toEqual([1, 2]);
  });

  it('reports 0 completed points when they were not stored', async () => {
    const s = setup();
    await s.completed(1, { committedPoints: 8, completedPoints: null });

    expect(await s.report()).toMatchObject({
      sprints: [{ committedPoints: 8, completedPoints: 0 }],
      average: 0,
    });
  });

  it('reports 0 committed points when they were not stored', async () => {
    const s = setup();
    await s.completed(1, { committedPoints: null, completedPoints: 3 });

    expect((await s.report()).sprints).toMatchObject([{ committedPoints: 0, completedPoints: 3 }]);
  });

  it('keeps a commitment of zero next to the completed points', async () => {
    const s = setup();
    await s.completed(1, { committedPoints: 0, completedPoints: 3 });

    expect((await s.report()).sprints).toMatchObject([{ committedPoints: 0, completedPoints: 3 }]);
  });

  it('differs from the planning velocity when four sprints are completed', async () => {
    const s = setup();
    await s.fourSprints();

    expect((await s.report()).average).toBe(18.25);
    expect((await s.planningVelocity()).average).toBe(21);
  });

  it('equals the planning velocity when three sprints are completed', async () => {
    const s = setup();
    await s.completed(1, { completedPoints: 20 });
    await s.completed(2, { completedPoints: 21 });
    await s.completed(3, { completedPoints: 21 });

    expect((await s.report()).average).toBe(62 / 3);
    expect((await s.planningVelocity()).average).toBe(62 / 3);
  });
});
