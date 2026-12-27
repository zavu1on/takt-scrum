import { beforeEach, describe, expect, it } from 'vitest';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { aSprint } from '../../testing/sprint.factory.js';
import { FindSprintRefsUseCase } from './find-sprint-refs.use-case.js';

describe('FindSprintRefsUseCase', () => {
  let useCase: FindSprintRefsUseCase;

  beforeEach(async () => {
    const sprints = new InMemorySprintRepository();
    await sprints.add(aSprint({ id: 'sprint-1', number: 1, name: 'Спринт 1' }));
    await sprints.add(aSprint({ id: 'sprint-2', number: 2, projectId: 'project-2' }));
    await sprints.add(aSprint({ id: 'sprint-3', number: 3, organizationId: 'org-2' }));
    useCase = new FindSprintRefsUseCase(sprints);
  });

  it('gives the numbers and names of the sprints of the organization', async () => {
    const refs = await useCase.execute({
      organizationId: 'org-1',
      sprintIds: ['sprint-1', 'sprint-2', 'sprint-3', 'unknown'],
    });

    expect(refs).toEqual([
      { id: 'sprint-1', number: 1, name: 'Спринт 1' },
      { id: 'sprint-2', number: 2, name: 'Спринт 2' },
    ]);
  });
});
