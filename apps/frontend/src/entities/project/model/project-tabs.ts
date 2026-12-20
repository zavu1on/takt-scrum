import type { ProjectSummary } from '@takt/contracts';

export interface ProjectTabs {
  recent: ProjectSummary[];
  favorites: ProjectSummary[];
  archived: ProjectSummary[];
}

/** Sorts favorites by name with the collator of the interface language. */
function byName(collator: Intl.Collator) {
  return (a: ProjectSummary, b: ProjectSummary) => collator.compare(a.name, b.name);
}

/**
 * Splits the projects of an organization into the three tabs of the projects screen.
 * @param projects The list in the order of the server: the most recently opened first.
 * @param collator Compares names in the language of the interface.
 */
export function projectTabs(projects: ProjectSummary[], collator: Intl.Collator): ProjectTabs {
  const active = projects.filter((project) => project.archivedAt === null);
  return {
    recent: active,
    favorites: active.filter((project) => project.isFavorite).toSorted(byName(collator)),
    archived: projects.filter((project) => project.archivedAt !== null),
  };
}
