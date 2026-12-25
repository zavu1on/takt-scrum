import type { PulseConfig } from './pulse-config.js';
import { PulseComponent, PulseComponentKinds, toShare } from './pulse-component.js';
import { type PulseIssue, PulseIssueStatuses } from './pulse-issue.js';

/** Blockers and stale work: how much of the work in progress is stuck. */
export class FlowComponent extends PulseComponent {
  readonly kind = PulseComponentKinds.Flow;

  private constructor(
    weight: number,
    value: number,
    readonly stuckIssueIds: readonly string[],
  ) {
    super(weight, value);
  }

  static of(issues: readonly PulseIssue[], config: PulseConfig): FlowComponent {
    const inWork = issues.filter(
      ({ status }) =>
        status === PulseIssueStatuses.InProgress || status === PulseIssueStatuses.Review,
    );
    const stuck = inWork.filter((issue) => issue.blocked || issue.stale);
    const value = toShare(1 - stuck.length / Math.max(1, inWork.length) / config.stuckShareLimit);
    return new FlowComponent(
      config.flowWeight,
      value,
      stuck.map((issue) => issue.id),
    );
  }
}
