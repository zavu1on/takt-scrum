import { makeProject } from '@/test/projects';
import { projectTabs } from './project-tabs';

const collator = new Intl.Collator('ru');

describe('projectTabs', () => {
  it('puts every active project into «Недавние» in the order of the server', () => {
    const web = makeProject({ key: 'WEB', name: 'Сайт' });
    const tkt = makeProject({ key: 'TKT', name: 'Takt' });
    const tabs = projectTabs([web, tkt], collator);
    expect(tabs.recent.map((p) => p.key)).toEqual(['WEB', 'TKT']);
  });

  it('puts favourites without archived ones into «Избранные», sorted by name', () => {
    const tabs = projectTabs(
      [
        makeProject({ key: 'WEB', name: 'Сайт', isFavorite: true }),
        makeProject({ key: 'TKT', name: 'Takt' }),
        makeProject({ key: 'ADM', name: 'Админка', isFavorite: true }),
        makeProject({
          key: 'OLD',
          name: 'Old',
          isFavorite: true,
          archivedAt: '2026-02-01T00:00:00Z',
        }),
      ],
      collator,
    );
    expect(tabs.favorites.map((p) => p.key)).toEqual(['ADM', 'WEB']);
  });

  it('puts only projects with archivedAt into «Архивные» and keeps them out of the other tabs', () => {
    const tabs = projectTabs(
      [
        makeProject({ key: 'TKT' }),
        makeProject({ key: 'OLD', archivedAt: '2026-02-01T00:00:00Z' }),
      ],
      collator,
    );
    expect(tabs.archived.map((p) => p.key)).toEqual(['OLD']);
    expect(tabs.recent.map((p) => p.key)).toEqual(['TKT']);
  });
});
