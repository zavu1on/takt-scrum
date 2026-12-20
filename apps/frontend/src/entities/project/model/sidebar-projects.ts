import type { ProjectSummary } from '@takt/contracts';
import { projectTabs } from './project-tabs';

export const SIDEBAR_PROJECTS_LIMIT = 10;

/**
 * Picks the projects for the sidebar: favorites by name, then the other active projects in the
 * order of the server, no more than ten in total.
 */
export function sidebarProjects(
  projects: ProjectSummary[],
  collator: Intl.Collator,
): ProjectSummary[] {
  const { recent, favorites } = projectTabs(projects, collator);
  const others = recent.filter((project) => !project.isFavorite);
  return [...favorites, ...others].slice(0, SIDEBAR_PROJECTS_LIMIT);
}
