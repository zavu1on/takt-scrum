import type { BacklogResponse, BacklogSection, SprintBacklogSection } from '@takt/contracts';

/** Why a planned sprint cannot start. The first reason wins, as the server checks it first. */
export type SprintStartBlocker = 'activeSprintExists' | 'noIssues';

/** Tells if the section is the one of the active sprint. */
export function isActiveSprintSection(section: BacklogSection): boolean {
  return section.kind === 'sprint' && section.sprint.status === 'active';
}

/** The sections of planned sprints, in the order of the backlog. */
export function plannedSprintSections(backlog: BacklogResponse): SprintBacklogSection[] {
  return backlog.sections.filter(
    (section): section is SprintBacklogSection =>
      section.kind === 'sprint' && section.sprint.status === 'planned',
  );
}

/** The sections of the active and the planned sprints, in the order of the backlog. */
export function openSprintSections(backlog: BacklogResponse): SprintBacklogSection[] {
  return backlog.sections.filter(
    (section): section is SprintBacklogSection =>
      section.kind === 'sprint' && section.sprint.status !== 'completed',
  );
}

/**
 * Returns why the sprint cannot start, or `null` when it can. The sprint counts all its issues,
 * also those that the backlog filter hides.
 */
export function sprintStartBlocker(
  section: SprintBacklogSection,
  backlog: BacklogResponse,
): SprintStartBlocker | null {
  if (backlog.sections.some(isActiveSprintSection)) return 'activeSprintExists';
  if (section.issues.length === 0) return 'noIssues';
  return null;
}
