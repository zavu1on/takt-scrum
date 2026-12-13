import type { IssueSummary } from '@takt/contracts';

/** The number of issues of a section and the sum of their estimates. Issues without an estimate add nothing. */
export function sectionTotals(issues: readonly Pick<IssueSummary, 'storyPoints'>[]): {
  count: number;
  storyPoints: number;
} {
  return {
    count: issues.length,
    storyPoints: issues.reduce((sum, issue) => sum + (issue.storyPoints ?? 0), 0),
  };
}
