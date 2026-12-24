import { openSprintSections } from '@/entities/sprint';
import type { BacklogResponse, IssueSummary } from '@takt/contracts';

/** One command of the row menu: where to move the issue and after which issue. */
export interface MoveMenuTarget {
  /** The open sprint to move to, or null for the backlog. */
  sprintId: string | null;
  /** The name of the sprint, null for the backlog. */
  sprintName: string | null;
  /** The issue the moved one goes after, null for the start of the section. */
  afterIssueId: string | null;
}

/**
 * Builds the commands of the row menu. An issue goes to the end of an open sprint, the active one first, or to the start of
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
  const targets: MoveMenuTarget[] = [];
  for (const section of openSprintSections(backlog)) {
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
