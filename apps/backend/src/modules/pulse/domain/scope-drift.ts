import { type ScopeLogEntry, ScopeLogKinds } from './scope-log.js';

interface Totals {
  addedIssues: number;
  addedPoints: number;
  removedIssues: number;
  removedPoints: number;
  grownPoints: number;
}

/**
 * How the scope of a sprint differs now from the scope at its start. All changes of one issue give
 * one result, so a change that was undone does not count.
 */
export class ScopeDrift {
  private constructor(private readonly totals: Totals) {}

  /**
   * @param log the entries from the newest to the oldest. Entries can have the same time, so their
   * order is the only thing that says which came first.
   */
  static of(log: readonly ScopeLogEntry[]): ScopeDrift {
    const entries = new Map<string, { first: ScopeLogEntry; last: ScopeLogEntry }>();
    for (const entry of log.toReversed()) {
      entries.set(entry.issueId, {
        first: entries.get(entry.issueId)?.first ?? entry,
        last: entry,
      });
    }
    const totals = {
      addedIssues: 0,
      addedPoints: 0,
      removedIssues: 0,
      removedPoints: 0,
      grownPoints: 0,
    };
    for (const { first, last } of entries.values()) {
      const wasThere = first.kind !== ScopeLogKinds.Added;
      const isThere = last.kind !== ScopeLogKinds.Removed;
      if (!wasThere && isThere) {
        totals.addedIssues += 1;
        totals.addedPoints += last.pointsAfter ?? 0;
      } else if (wasThere && !isThere) {
        totals.removedIssues += 1;
        totals.removedPoints += first.pointsBefore ?? 0;
      } else if (wasThere) {
        totals.grownPoints += Math.max(0, (last.pointsAfter ?? 0) - (first.pointsBefore ?? 0));
      }
    }
    return new ScopeDrift(totals);
  }

  get addedIssues(): number {
    return this.totals.addedIssues;
  }
  get addedPoints(): number {
    return this.totals.addedPoints;
  }
  get removedIssues(): number {
    return this.totals.removedIssues;
  }
  get removedPoints(): number {
    return this.totals.removedPoints;
  }
  get grownPoints(): number {
    return this.totals.grownPoints;
  }
}
