import type { SprintBacklogSection } from '@takt/contracts';

/** The commitment of an active sprint, its scope now and their difference, in story points. */
export interface SprintScope {
  committed: number;
  current: number;
  delta: number;
}

/**
 * Compares the points committed at the start with the points of all issues of the section now.
 * The filter of the page does not matter: pass the whole section, not the visible rows.
 */
export function sprintScopeSummary(section: SprintBacklogSection): SprintScope {
  const committed = section.sprint.committedPoints ?? 0;
  const current = section.issues.reduce((sum, issue) => sum + (issue.storyPoints ?? 0), 0);
  return { committed, current, delta: current - committed };
}
