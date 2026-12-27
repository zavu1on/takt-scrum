import type { PulseConfig } from './pulse-config.js';
import { PulseComponent, PulseComponentKinds, toShare } from './pulse-component.js';
import { PulseUnits, ScopeReason } from './pulse-reason.js';
import { ScopeDrift } from './scope-drift.js';
import type { ScopeLogEntry } from './scope-log.js';

export interface ScopeInput {
  /** The scope log from the newest entry to the oldest. */
  log: readonly ScopeLogEntry[];
  committedPoints: number;
  committedIssueCount: number;
}

/** How much the scope of the sprint has grown or shrunk against the commitment. */
export class ScopeComponent extends PulseComponent {
  readonly kind = PulseComponentKinds.Scope;

  private constructor(
    weight: number,
    value: number,
    /** Added and grown size plus the counted part of the removed size. */
    readonly netChange: number,
    private readonly unit: PulseUnits,
    private readonly added: number,
    private readonly removed: number,
    private readonly commitment: number,
  ) {
    super(weight, value);
  }

  static of(input: ScopeInput, config: PulseConfig): ScopeComponent {
    const drift = ScopeDrift.of(input.log);
    // A sprint without a single estimate at the start has no points to compare with.
    const byIssues = input.committedPoints === 0;
    const added = byIssues ? drift.addedIssues : drift.addedPoints + drift.grownPoints;
    const removed = byIssues ? drift.removedIssues : drift.removedPoints;
    const commitment = byIssues ? input.committedIssueCount : input.committedPoints;
    const netChange = added + removed * config.removedShare;
    const value = toShare(1 - netChange / commitment / config.scopeChangeLimit);
    const unit = byIssues ? PulseUnits.Issues : PulseUnits.Points;
    return new ScopeComponent(
      config.scopeWeight,
      value,
      netChange,
      unit,
      added,
      removed,
      commitment,
    );
  }

  reason(): ScopeReason | null {
    if (this.netChange === 0) return null;
    const change = (size: number) => ({ size, share: size / this.commitment });
    return new ScopeReason(this.unit, change(this.added), change(this.removed));
  }
}
