import { describe, expect, it } from 'vitest';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { aSprint } from '../../testing/sprint.factory.js';
import { FindSprintByNumberUseCase } from './find-sprint-by-number.use-case.js';

describe('FindSprintByNumberUseCase', () => {
  const useCase = async () => {
    const sprints = new InMemorySprintRepository();
    await sprints.add(aSprint({ number: 2 }));
    return new FindSprintByNumberUseCase(sprints);
  };

  it('gives the sprint of the project with the number', async () => {
    const find = await useCase();

    await expect(find.execute({ projectId: 'project-1', number: 2 })).resolves.toMatchObject({
      id: 'sprint-2',
    });
  });

  it('gives null for a number the project does not have', async () => {
    const find = await useCase();

    await expect(find.execute({ projectId: 'project-1', number: 99 })).resolves.toBeNull();
    await expect(find.execute({ projectId: 'project-2', number: 2 })).resolves.toBeNull();
  });
});
