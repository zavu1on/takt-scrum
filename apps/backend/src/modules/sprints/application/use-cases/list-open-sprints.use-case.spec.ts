import { describe, expect, it } from 'vitest';
import { SprintStatuses } from '../../domain/sprint-statuses.js';
import { aSprint } from '../../testing/sprint.factory.js';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { ListOpenSprintsUseCase } from './list-open-sprints.use-case.js';

describe('ListOpenSprintsUseCase', () => {
  it('orders sprints by start date and then by number', async () => {
    const sprints = new InMemorySprintRepository();
    await sprints.add(aSprint({ number: 1, startDate: '2027-01-18', endDate: '2027-01-31' }));
    await sprints.add(aSprint({ number: 2, startDate: '2027-01-04', endDate: '2027-01-17' }));
    await sprints.add(aSprint({ number: 3, startDate: '2027-01-04', endDate: '2027-01-10' }));
    const listed = await new ListOpenSprintsUseCase(sprints).execute({ projectId: 'project-1' });
    expect(listed.map((sprint) => sprint.number)).toEqual([2, 3, 1]);
  });

  it('lists the active sprint first and leaves out completed sprints', async () => {
    const sprints = new InMemorySprintRepository();
    await sprints.add(aSprint({ number: 1, startDate: '2027-01-04', endDate: '2027-01-17' }));
    await sprints.add(
      aSprint({
        number: 2,
        status: SprintStatuses.Active,
        startDate: '2027-01-18',
        endDate: '2027-01-31',
      }),
    );
    await sprints.add(aSprint({ number: 3, status: SprintStatuses.Completed }));
    const listed = await new ListOpenSprintsUseCase(sprints).execute({ projectId: 'project-1' });
    expect(listed.map((sprint) => sprint.number)).toEqual([2, 1]);
  });

  it('lists only sprints of the project', async () => {
    const sprints = new InMemorySprintRepository();
    await sprints.add(aSprint({ number: 1, projectId: 'project-2' }));
    const listed = await new ListOpenSprintsUseCase(sprints).execute({ projectId: 'project-1' });
    expect(listed).toEqual([]);
  });
});
