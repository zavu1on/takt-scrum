import type { PulseConfig } from './pulse-config.js';
import { PulseComponent, PulseComponentKinds, toShare, withoutNoise } from './pulse-component.js';
import { type PulseIssue, PulseIssueStatuses } from './pulse-issue.js';
import { PaceReason, PulseUnits } from './pulse-reason.js';
import type { SprintDays } from './sprint-days.js';

export interface PaceInput {
  issues: readonly PulseIssue[];
  days: Pick<SprintDays, 'elapsed' | 'total'>;
}

/** How far the remaining work is behind an even burndown. */
export class PaceComponent extends PulseComponent {
  readonly kind = PulseComponentKinds.Pace;

  private constructor(
    weight: number,
    value: number | null,
    readonly lag: number | null,
    private readonly unit: PulseUnits,
    /** The lag in the unit of the scope, not rounded. */
    private readonly lagSize: number,
  ) {
    super(weight, value);
  }

  static of({ issues, days }: PaceInput, config: PulseConfig): PaceComponent {
    const estimated = issues.some((issue) => issue.storyPoints !== null);
    const unit = estimated ? PulseUnits.Points : PulseUnits.Issues;
    const sizeOf = estimated ? sumPoints : countIssues;
    const scope = sizeOf(issues);
    const remaining = sizeOf(issues.filter((i) => i.status !== PulseIssueStatuses.Done));
    if (scope === 0 || days.total === 0) {
      return new PaceComponent(config.paceWeight, null, null, unit, 0);
    }
    const ideal = (scope * (days.total - days.elapsed)) / days.total;
    const lag = (remaining - ideal) / scope;
    const early = days.elapsed / days.total < config.paceSmoothingShare;
    const weight = early ? config.paceWeight * config.paceSmoothingFactor : config.paceWeight;
    const value = toShare(1 - lag / config.paceLagLimit);
    return new PaceComponent(weight, value, lag, unit, lag * scope);
  }

  reason(): PaceReason | null {
    if (this.lag === null || this.lag <= 0) return null;
    return new PaceReason(this.unit, this.lag, Math.max(1, Math.round(withoutNoise(this.lagSize))));
  }
}

function countIssues(issues: readonly PulseIssue[]): number {
  return issues.length;
}

function sumPoints(issues: readonly PulseIssue[]): number {
  return issues.reduce((sum, issue) => sum + (issue.storyPoints ?? 0), 0);
}
