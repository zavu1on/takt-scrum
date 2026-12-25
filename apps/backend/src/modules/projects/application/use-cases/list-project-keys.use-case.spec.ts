import { describe, expect, it } from 'vitest';
import { InMemoryProjectRepository } from '../../testing/in-memory-project.repository.js';
import { aProject } from '../../testing/project.factory.js';
import { ListProjectKeysUseCase } from './list-project-keys.use-case.js';

describe('ListProjectKeysUseCase', () => {
  it('returns the keys of the listed projects that are not archived', async () => {
    const projects = new InMemoryProjectRepository();
    await projects.add(aProject({ id: 'tkt', key: 'TKT' }));
    await projects.add(aProject({ id: 'web', key: 'WEB', archivedAt: new Date('2027-01-01') }));
    await projects.add(aProject({ id: 'api', key: 'API' }));

    const keys = await new ListProjectKeysUseCase(projects).execute({ projectIds: ['tkt', 'web'] });

    expect(keys).toEqual([{ id: 'tkt', key: 'TKT' }]);
  });
});
