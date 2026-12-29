import type { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import type { IssueAging } from './issue-aging.js';
import { IssueStatuses } from './issue-enums.js';
import { StaleIssueRule } from './stale-issue-rule.js';

export interface StatusChange {
  at: Date;
  from: IssueStatuses;
  to: IssueStatuses;
}

export interface BlockEvent {
  at: Date;
  /** True for a block and for a new reason of it, false for an unblock. */
  blocked: boolean;
}

export interface IssueWorkHistoryFacts {
  /** The status of the issue now. */
  status: IssueStatuses;
  /** From the oldest to the newest. */
  statusChanges: readonly StatusChange[];
  /** From the oldest to the newest. */
  blockEvents: readonly BlockEvent[];
}

/** A time from `from` up to `to`. */
export interface TimeSpan {
  from: Date;
  to: Date;
}

interface StatusPeriod extends TimeSpan {
  status: IssueStatuses;
}

const BEGINNING = new Date(-8.64e15);
const END = new Date(8.64e15);

/** @returns the common time of two spans, or null when it is empty or has no length */
function intersect(a: TimeSpan, b: TimeSpan): TimeSpan | null {
  const from = a.from > b.from ? a.from : b.from;
  const to = a.to < b.to ? a.to : b.to;
  return from < to ? { from, to } : null;
}

/** What happened to one issue over time, read inside the stays of the issue in a sprint. */
export class IssueWorkHistory {
  private readonly staleRule = new StaleIssueRule();

  constructor(private readonly facts: IssueWorkHistoryFacts) {}

  /**
   * @param stays the times in which the issue was in the sprint
   * @returns the longest stall without a break, by the rule of the board, or null without any
   */
  longestStallIn(stays: readonly TimeSpan[], calendar: WorkingCalendar): IssueAging | null {
    let longest: IssueAging | null = null;
    for (const period of this.statusPeriods()) {
      for (const stay of stays) {
        const quiet = intersect(period, stay);
        if (quiet === null) continue;
        // The day of entry counts like the day of a status change: the days after it are quiet.
        const aging = this.staleRule.agingOf(
          { status: period.status, statusChangedAt: quiet.from },
          calendar,
          calendar.dayOf(quiet.to),
        );
        if (aging !== null && aging.days > (longest?.days ?? 0)) longest = aging;
      }
    }
    return longest;
  }

  /** @returns the working days that a block of the issue touched while it was in the sprint */
  blockedDaysIn(stays: readonly TimeSpan[], calendar: WorkingCalendar): number {
    const days = new Set<string>();
    // A move to Done does not unblock an issue, but its days in Done are not blocked time.
    const open = this.statusPeriods().filter((period) => period.status !== IssueStatuses.Done);
    for (const block of this.blockPeriods()) {
      for (const stay of stays) {
        const inSprint = intersect(block, stay);
        if (inSprint === null) continue;
        for (const period of open) {
          const span = intersect(inSprint, period);
          if (span === null) continue;
          // `to` is not a part of the span, so a span up to midnight does not touch the next day.
          const last = calendar.dayOf(new Date(span.to.getTime() - 1));
          for (let day = calendar.dayOf(span.from); !last.isBefore(day); day = day.addDays(1)) {
            if (calendar.isWorkingDay(day)) days.add(day.toString());
          }
        }
      }
    }
    return days.size;
  }

  private blockPeriods(): TimeSpan[] {
    const periods: TimeSpan[] = [];
    // An issue is free before its first event, unless that event unblocks it.
    let since = this.facts.blockEvents[0]?.blocked === false ? BEGINNING : null;
    for (const { at, blocked } of this.facts.blockEvents) {
      if (blocked) {
        // A repeated block only changes the reason.
        since ??= at;
      } else if (since !== null) {
        periods.push({ from: since, to: at });
        since = null;
      }
    }
    if (since !== null) periods.push({ from: since, to: END });
    return periods;
  }

  private statusPeriods(): StatusPeriod[] {
    const { status, statusChanges } = this.facts;
    const first = { status: statusChanges[0]?.from ?? status, from: BEGINNING };
    const starts = [first, ...statusChanges.map(({ at, to }) => ({ status: to, from: at }))];
    return starts.map((start, index) => ({ ...start, to: starts[index + 1]?.from ?? END }));
  }
}
