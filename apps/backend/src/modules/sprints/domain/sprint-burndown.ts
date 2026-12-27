import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import type { BurndownCutoff, BurndownIdealDay, BurndownPeriod } from './burndown-period.js';
import { type SprintScopeChange, SprintScopeChangeKinds } from './sprint-scope-change.js';

/** A change of the status of an issue, seen as done or not done. */
export interface DoneChange {
  at: Date;
  wasDone: boolean;
  isDone: boolean;
}

/** When an issue was done: its status now and the changes of it. */
export class DoneHistory {
  constructor(
    private readonly doneNow: boolean,
    /** From the oldest to the newest. */
    private readonly changes: readonly DoneChange[],
  ) {}

  /**
   * @returns the status after the last change that counts. Without one, the previous value of the
   * first later change tells the status, and without changes the status now does.
   */
  isDone(counts: BurndownCutoff): boolean {
    const last = this.changes.findLast((change) => counts(change.at));
    return last?.isDone ?? this.changes[0]?.wasDone ?? this.doneNow;
  }
}

/** What the remaining work of a burndown is counted in. */
export enum BurndownUnits {
  Points = 'points',
  Issues = 'issues',
}

/** An issue that is or was in the sprint. */
export interface BurndownIssue {
  issueId: string;
  /** The issue was in the sprint at the start. */
  committed: boolean;
  /** The estimate when the issue first joined the sprint. */
  pointsAtAdd: number | null;
  history: DoneHistory;
}

export interface SprintBurndownInput {
  period: BurndownPeriod;
  issues: readonly BurndownIssue[];
  /** The scope log of the sprint, in any order. */
  changes: readonly SprintScopeChange[];
}

export interface BurndownDay extends BurndownIdealDay {
  /** Null for a day the sprint has not reached. */
  remaining: number | null;
}

/** An issue that is in the sprint at some moment, with its estimate at that moment. */
interface ScopeMember {
  issue: BurndownIssue;
  points: number | null;
}

export interface BurndownScopeEntry {
  /** The day of the change in the time zone of the organization. */
  date: CalendarDate;
  change: SprintScopeChange;
}

/** The remaining work of a sprint by day, next to the ideal line. */
export class SprintBurndown {
  private constructor(
    readonly unit: BurndownUnits,
    /** The start of the ideal line, in the unit of the chart. */
    readonly committed: number,
    /** Issues without an estimate at the last moment of the chart. */
    readonly unestimatedIssues: number,
    readonly start: { date: CalendarDate; remaining: number },
    readonly today: CalendarDate | null,
    readonly days: readonly BurndownDay[],
    /** The whole scope log, from the oldest entry to the newest. */
    readonly scopeChanges: readonly BurndownScopeEntry[],
  ) {}

  static of({ period, issues, changes }: SprintBurndownInput): SprintBurndown {
    const log = changes.toSorted(oldestFirst);
    const commitment = issues
      .filter((issue) => issue.committed)
      .map((issue) => ({ issue, points: issue.pointsAtAdd }));
    // One unit for the whole chart, chosen by the scope at its last moment, as the pace of the Pulse.
    const lastScope = scopeAt(issues, log, period.atEndOf(period.lastRemainingDay));
    const estimated = lastScope.some((member) => member.points !== null);
    const unit = estimated ? BurndownUnits.Points : BurndownUnits.Issues;
    const sizeOf = estimated ? sumPoints : countIssues;
    const committed = sizeOf(commitment);
    const remainingAt = (counts: BurndownCutoff) =>
      sizeOf(scopeAt(issues, log, counts).filter(({ issue }) => !issue.history.isDone(counts)));
    const reached = (day: CalendarDate) =>
      !day.isBefore(period.startDay) && !period.lastRemainingDay.isBefore(day);
    const days = period.idealLine(committed).map((day) => ({
      ...day,
      remaining: reached(day.date) ? remainingAt(period.atEndOf(day.date)) : null,
    }));
    return new SprintBurndown(
      unit,
      committed,
      lastScope.filter((member) => member.points === null).length,
      { date: period.startDay, remaining: remainingAt(period.atStart()) },
      period.today,
      days,
      log.map((change) => ({ date: period.dayOf(change.occurredAt), change })),
    );
  }
}

/**
 * Replays the log over the commitment. The estimates come only from the commitment and the log,
 * so that a later edit of an issue does not change the past days.
 */
function scopeAt(
  issues: readonly BurndownIssue[],
  log: readonly SprintScopeChange[],
  counts: BurndownCutoff,
): ScopeMember[] {
  const members = new Map<string, number | null>(
    issues.filter((issue) => issue.committed).map((issue) => [issue.issueId, issue.pointsAtAdd]),
  );
  for (const change of log) {
    if (!counts(change.occurredAt)) continue;
    if (change.kind === SprintScopeChangeKinds.Removed) {
      members.delete(change.issueId);
    } else if (change.kind === SprintScopeChangeKinds.Added || members.has(change.issueId)) {
      members.set(change.issueId, change.pointsAfter);
    }
  }
  return issues.flatMap((issue) => {
    const points = members.get(issue.issueId);
    return points === undefined ? [] : [{ issue, points }];
  });
}

function oldestFirst(a: SprintScopeChange, b: SprintScopeChange): number {
  // Ids are UUID v7, so they keep the order of entries made in the same millisecond.
  return a.occurredAt.getTime() - b.occurredAt.getTime() || a.id.localeCompare(b.id);
}

function countIssues(members: readonly ScopeMember[]): number {
  return members.length;
}

function sumPoints(members: readonly ScopeMember[]): number {
  return members.reduce((total, member) => total + (member.points ?? 0), 0);
}
