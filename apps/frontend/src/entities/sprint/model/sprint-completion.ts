import type { BoardIssue, BoardResponse } from '@takt/contracts';

/**
 * The share of the committed story points that is completed, as a whole percent.
 * It may be above 100.
 * @returns `null` for a commitment of 0, because there is nothing to compare with.
 */
export function completionPercent(completed: number, committed: number): number | null {
  return committed === 0 ? null : Math.round((completed / committed) * 100);
}

/** What the dialog of the completion shows about the active sprint. */
export interface SprintCompletionSummary {
  committed: number;
  completed: number;
  /** The issues that are not done, in the order of the board. */
  openIssues: BoardIssue[];
}

/** Counts the summary from the board. Pass the whole board: the filter does not matter. */
export function sprintCompletionSummary({
  sprint,
  issues,
}: BoardResponse): SprintCompletionSummary {
  let completed = 0;
  const openIssues: BoardIssue[] = [];
  for (const issue of issues) {
    if (issue.status === 'done') completed += issue.storyPoints ?? 0;
    else openIssues.push(issue);
  }
  return { committed: sprint?.committedPoints ?? 0, completed, openIssues };
}
