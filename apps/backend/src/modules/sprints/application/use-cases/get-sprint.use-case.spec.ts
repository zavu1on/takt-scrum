import { describe, expect, it } from 'vitest';
import { InMemorySprintRepository } from '../../testing/in-memory-sprint.repository.js';
import { aSprint } from '../../testing/sprint.factory.js';
import { GetSprintUseCase } from './get-sprint.use-case.js';

describe('GetSprintUseCase', () => {
  it('returns a sprint of the project', async () => {
    const sprints = new InMemorySprintRepository();
    await sprints.add(aSprint({ id: 'sprint-a' }));
    const found = await new GetSprintUseCase(sprints).execute({
      projectId: 'project-1',
      sprintId: 'sprint-a',
    });
    expect(found?.id).toBe('sprint-a');
  });

  it('returns null for a sprint of another project', async () => {
    const sprints = new InMemorySprintRepository();
    await sprints.add(aSprint({ id: 'sprint-a', projectId: 'project-2' }));
    const found = await new GetSprintUseCase(sprints).execute({
      projectId: 'project-1',
      sprintId: 'sprint-a',
    });
    expect(found).toBeNull();
  });

  it('returns null for an unknown sprint', async () => {
    const sprints = new InMemorySprintRepository();
    const found = await new GetSprintUseCase(sprints).execute({
      projectId: 'project-1',
      sprintId: 'nope',
    });
    expect(found).toBeNull();
  });
});
