import {
  oldestFirst,
  type SprintScopeChange,
  SprintScopeChangeKinds,
} from './sprint-scope-change.js';
import { type SprintScopeItem, SprintScopeOutcomes } from './sprint-scope-item.js';

export interface SprintReportInput {
  /** The records of a completed sprint, one for each issue that was in it. */
  items: readonly SprintScopeItem[];
  /** The scope log of the sprint, in any order. */
  changes: readonly SprintScopeChange[];
}

/** An issue that was in the sprint: how it got there, how it ended and its two estimates. */
export interface ReportedIssue {
  issueId: string;
  committed: boolean;
  outcome: SprintScopeOutcomes;
  /** The estimate at the start, or when the issue first joined the sprint. */
  firstPoints: number | null;
  /** The last estimate in the sprint, before the completion or the removal. */
  lastPoints: number | null;
}

/**
 * The six sums of the report in story points; an empty estimate counts as 0. It is always true that
 * committed + added + estimateChange = completed + carriedOver + removed, because every issue has
 * one place on each side.
 */
export interface SprintReportPoints {
  committed: number;
  added: number;
  /** The sum of the last estimates minus the first ones, with a sign. */
  estimateChange: number;
  completed: number;
  carriedOver: number;
  removed: number;
}

/** What happened to every issue of a completed sprint. */
export class SprintReport {
  private constructor(
    readonly points: SprintReportPoints,
    /** In the order of the records. */
    readonly issues: readonly ReportedIssue[],
  ) {}

  /** @throws Error when a record has no outcome */
  static of({ items, changes }: SprintReportInput): SprintReport {
    // A later entry of an issue replaces the earlier one.
    const lastChanges = new Map(
      changes.toSorted(oldestFirst).map((change) => [change.issueId, change]),
    );
    const issues = items.map((item) => ({
      issueId: item.issueId,
      committed: item.committed,
      outcome: outcomeOf(item),
      firstPoints: item.pointsAtAdd,
      lastPoints: lastPointsOf(item, lastChanges.get(item.issueId)),
    }));
    return new SprintReport(pointsOf(issues), issues);
  }
}

function pointsOf(issues: readonly ReportedIssue[]): SprintReportPoints {
  const committed = issues.filter((issue) => issue.committed);
  const added = issues.filter((issue) => !issue.committed);
  const endedAs = (outcome: SprintScopeOutcomes) =>
    sumOfLast(issues.filter((issue) => issue.outcome === outcome));
  return {
    committed: sumOfFirst(committed),
    added: sumOfFirst(added),
    estimateChange: sumOfLast(issues) - sumOfFirst(issues),
    completed: endedAs(SprintScopeOutcomes.Done),
    carriedOver: endedAs(SprintScopeOutcomes.CarriedOver),
    removed: endedAs(SprintScopeOutcomes.Removed),
  };
}

function sumOfFirst(issues: readonly ReportedIssue[]): number {
  return issues.reduce((total, issue) => total + (issue.firstPoints ?? 0), 0);
}

function sumOfLast(issues: readonly ReportedIssue[]): number {
  return issues.reduce((total, issue) => total + (issue.lastPoints ?? 0), 0);
}

function lastPointsOf(item: SprintScopeItem, last: SprintScopeChange | undefined): number | null {
  if (last === undefined) return item.pointsAtAdd;
  // A removal has no estimate after it: the issue left with the one it had.
  return last.kind === SprintScopeChangeKinds.Removed ? last.pointsBefore : last.pointsAfter;
}

/** A completion gives every record an outcome, so a missing one is a bug, not a domain case. */
function outcomeOf(item: SprintScopeItem): SprintScopeOutcomes {
  if (item.outcome === null) {
    throw new Error(`The record of the issue ${item.issueId} has no outcome`);
  }
  return item.outcome;
}
