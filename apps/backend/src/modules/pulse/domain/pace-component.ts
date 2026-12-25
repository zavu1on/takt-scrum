import type { PulseConfig } from './pulse-config.js';
import { PulseComponent, PulseComponentKinds, toShare } from './pulse-component.js';
import { type PulseIssue, PulseIssueStatuses } from './pulse-issue.js';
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
  ) {
    super(weight, value);
  }

  static of({ issues, days }: PaceInput, config: PulseConfig): PaceComponent {
    const sizeOf = issues.some((issue) => issue.storyPoints !== null) ? sumPoints : countIssues;
    const scope = sizeOf(issues);
    const remaining = sizeOf(issues.filter((i) => i.status !== PulseIssueStatuses.Done));
    if (scope === 0 || days.total === 0) {
      return new PaceComponent(config.paceWeight, null, null);
    }
    const ideal = (scope * (days.total - days.elapsed)) / days.total;
    const lag = (remaining - ideal) / scope;
    const early = days.elapsed / days.total < config.paceSmoothingShare;
    const weight = early ? config.paceWeight * config.paceSmoothingFactor : config.paceWeight;
    return new PaceComponent(weight, toShare(1 - lag / config.paceLagLimit), lag);
  }
}

function countIssues(issues: readonly PulseIssue[]): number {
  return issues.length;
}

function sumPoints(issues: readonly PulseIssue[]): number {
  return issues.reduce((sum, issue) => sum + (issue.storyPoints ?? 0), 0);
}
