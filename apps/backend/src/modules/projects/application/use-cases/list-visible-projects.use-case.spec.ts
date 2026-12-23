import { describe, expect, it } from 'vitest';
import { InMemoryProjectListQuery } from '../../testing/in-memory-project-list.query.js';
import type { ProjectListItem } from '../ports/project-list.query.js';
import { ListVisibleProjectsUseCase } from './list-visible-projects.use-case.js';

const item = (key: string, archivedAt: Date | null = null): ProjectListItem => ({
  id: `id-${key}`,
  key,
  name: `Project ${key}`,
  description: null,
  sprintLength: 14,
  createdAt: new Date('2026-12-01T09:00:00Z'),
  archivedAt,
  isFavorite: false,
  lastOpenedAt: null,
});

const setup = () => {
  const list = new InMemoryProjectListQuery();
  const useCase = new ListVisibleProjectsUseCase(list);
  const visible = () => useCase.execute({ organizationId: 'org-1', membershipId: 'anna' });
  return { list, visible };
};

describe('ListVisibleProjectsUseCase', () => {
  it('leaves out the archived projects', async () => {
    const { list, visible } = setup();
    list.setList('org-1', 'anna', [item('TKT'), item('OLD', new Date('2026-12-02T09:00:00Z'))]);

    expect(await visible()).toEqual([{ id: 'id-TKT', key: 'TKT', name: 'Project TKT' }]);
  });

  it('keeps the order of the project list of the member', async () => {
    const { list, visible } = setup();
    list.setList('org-1', 'anna', [item('BBB'), item('AAA'), item('CCC')]);

    expect((await visible()).map((project) => project.key)).toEqual(['BBB', 'AAA', 'CCC']);
  });

  it('returns no projects for an organization without projects', async () => {
    const { visible } = setup();

    expect(await visible()).toEqual([]);
  });
});
