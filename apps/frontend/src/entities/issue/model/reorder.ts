import type { BacklogResponse, IssueSummary } from '@takt/contracts';

/**
 * Moves an issue right after the anchor issue, or to the start when the anchor is null.
 * @returns The issues in the new order. The input is not changed.
 */
export function moveIssue<T extends { id: string }>(
  issues: T[],
  issueId: string,
  afterIssueId: string | null,
): T[] {
  const moved = issues.find(({ id }) => id === issueId);
  if (!moved) return issues;
  const rest = issues.filter(({ id }) => id !== issueId);
  const at = afterIssueId === null ? 0 : rest.findIndex(({ id }) => id === afterIssueId) + 1;
  return [...rest.slice(0, at), moved, ...rest.slice(at)];
}

/**
 * Builds the move request for the issue at `fromIndex` going to `toIndex`.
 * @returns `afterIssueId` is the issue that stands before the moved one in the new order, or null
 *   for the first place. The result is null when nothing moves.
 */
export function moveTarget(
  issues: Pick<IssueSummary, 'id'>[],
  fromIndex: number,
  toIndex: number,
): { issueId: string; afterIssueId: string | null } | null {
  const moved = issues[fromIndex];
  if (fromIndex === toIndex || !moved || toIndex < 0 || toIndex >= issues.length) return null;
  const rest = issues.filter((_, index) => index !== fromIndex);
  return { issueId: moved.id, afterIssueId: rest[toIndex - 1]?.id ?? null };
}

/**
 * Takes the issue out of its section and puts it into the target section after the anchor, or at
 * the start when the anchor is null. The target is the planned sprint `sprintId`, or the backlog
 * when `sprintId` is null.
 * @returns The new backlog response. The input is not changed.
 */
export function moveIssueToSection(
  backlog: BacklogResponse,
  {
    issueId,
    sprintId,
    afterIssueId,
  }: { issueId: string; sprintId: string | null; afterIssueId: string | null },
): BacklogResponse {
  const moved = backlog.sections
    .flatMap((section) => section.issues)
    .find(({ id }) => id === issueId);
  if (!moved) return backlog;
  return {
    ...backlog,
    sections: backlog.sections.map((section) => {
      const rest = section.issues.filter(({ id }) => id !== issueId);
      const isTarget =
        section.kind === 'backlog' ? sprintId === null : section.sprint.id === sprintId;
      if (!isTarget) return { ...section, issues: rest };
      const at = afterIssueId === null ? 0 : rest.findIndex(({ id }) => id === afterIssueId) + 1;
      return { ...section, issues: [...rest.slice(0, at), moved, ...rest.slice(at)] };
    }),
  };
}
