import { makeProject } from '@/test/projects';
import { sidebarProjects } from './sidebar-projects';

const collator = new Intl.Collator('ru');

describe('sidebarProjects', () => {
  it('shows favorites by name first, then the other projects in the order of the server', () => {
    const result = sidebarProjects(
      [
        makeProject({ key: 'TKT', name: 'Takt' }),
        makeProject({ key: 'WEB', name: 'Сайт', isFavorite: true }),
        makeProject({ key: 'ADM', name: 'Админка', isFavorite: true }),
        makeProject({ key: 'CRM', name: 'CRM' }),
      ],
      collator,
    );
    expect(result.map((p) => p.key)).toEqual(['ADM', 'WEB', 'TKT', 'CRM']);
  });

  it('skips archived projects and shows no more than ten', () => {
    const projects = [
      ...Array.from({ length: 12 }, (_, i) =>
        makeProject({ key: `AA${String.fromCharCode(65 + i)}`, name: `P${i}` }),
      ),
      makeProject({
        key: 'OLD',
        name: 'Old',
        isFavorite: true,
        archivedAt: '2026-02-01T00:00:00Z',
      }),
    ];
    const result = sidebarProjects(projects, collator);
    expect(result).toHaveLength(10);
    expect(result.map((p) => p.key)).not.toContain('OLD');
    expect(result[0]?.key).toBe('AAA');
  });
});
