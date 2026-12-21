import { isActiveSprintSection, plannedSprintSections } from '@/entities/sprint';
import type { BacklogResponse, IssueSummary } from '@takt/contracts';

/** One command of the row menu: where to move the issue and after which issue. */
export interface MoveMenuTarget {
  /** The planned sprint to move to, or null for the backlog. */
  sprintId: string | null;
  /** The name of the sprint, null for the backlog. */
  sprintName: string | null;
  /** The issue the moved one goes after, null for the start of the section. */
  afterIssueId: string | null;
}

/**
 * Builds the commands of the row menu. An issue goes to the end of a planned sprint, or to the start of
 * the backlog. The sprint of the issue is not offered. An epic cannot be in a sprint, so it has none.
 */
export function moveMenuTargets(
  issue: Pick<IssueSummary, 'id' | 'type'>,
  backlog: BacklogResponse,
): MoveMenuTarget[] {
  if (issue.type === 'epic') return [];
  const ownSection = backlog.sections.find((section) =>
    section.issues.some(({ id }) => id === issue.id),
  );
  // The server does not move an issue into or out of an active sprint, so the menu has no commands for it.
  if (ownSection && isActiveSprintSection(ownSection)) return [];
  const targets: MoveMenuTarget[] = [];
  for (const section of plannedSprintSections(backlog)) {
    if (section === ownSection) continue;
    targets.push({
      sprintId: section.sprint.id,
      sprintName: section.sprint.name,
      afterIssueId: section.issues.at(-1)?.id ?? null,
    });
  }
  if (ownSection?.kind === 'sprint') {
    targets.push({ sprintId: null, sprintName: null, afterIssueId: null });
  }
  return targets;
}
