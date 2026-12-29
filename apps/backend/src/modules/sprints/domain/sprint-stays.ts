import type { SprintScopeItem } from './sprint-scope-item.js';
import {
  oldestFirst,
  type SprintScopeChange,
  SprintScopeChangeKinds,
} from './sprint-scope-change.js';

/** A time in which an issue was in a sprint, from `from` up to `to`. */
export interface SprintStay {
  issueId: string;
  from: Date;
  to: Date;
}

export interface SprintStaysInput {
  items: readonly SprintScopeItem[];
  /** The scope log of the sprint, in any order. */
  changes: readonly SprintScopeChange[];
  startedAt: Date;
  completedAt: Date;
}

/** Tells when the issues of a completed sprint were in it, by its commitment and its scope log. */
export class SprintStays {
  static of({ items, changes, startedAt, completedAt }: SprintStaysInput): SprintStay[] {
    const openSince = new Map<string, Date>(
      items.filter((item) => item.committed).map((item) => [item.issueId, startedAt]),
    );
    const stays: SprintStay[] = [];
    for (const { kind, issueId, occurredAt } of changes.toSorted(oldestFirst)) {
      if (kind === SprintScopeChangeKinds.Added) {
        openSince.set(issueId, occurredAt);
      } else if (kind === SprintScopeChangeKinds.Removed) {
        const from = openSince.get(issueId);
        if (from !== undefined) stays.push({ issueId, from, to: occurredAt });
        openSince.delete(issueId);
      }
    }
    // The completion ends every stay that is still open.
    for (const [issueId, from] of openSince) stays.push({ issueId, from, to: completedAt });
    return stays;
  }
}
