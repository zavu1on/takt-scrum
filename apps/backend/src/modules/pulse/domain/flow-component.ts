import type { PulseConfig } from './pulse-config.js';
import { PulseComponent, PulseComponentKinds, toShare } from './pulse-component.js';
import { type PulseIssue, PulseIssueStatuses } from './pulse-issue.js';
import { FlowReason, PulseStuckStates } from './pulse-reason.js';

export interface FlowInput {
  issues: readonly PulseIssue[];
  /** The stale threshold that has set the `stale` flags of the issues. */
  quietDays: number;
}

/** Blockers and stale work: how much of the work in progress is stuck. */
export class FlowComponent extends PulseComponent {
  readonly kind = PulseComponentKinds.Flow;

  private constructor(
    weight: number,
    value: number,
    private readonly stuck: readonly PulseIssue[],
    private readonly quietDays: number,
  ) {
    super(weight, value);
  }

  static of({ issues, quietDays }: FlowInput, config: PulseConfig): FlowComponent {
    const inWork = issues.filter(
      ({ status }) =>
        status === PulseIssueStatuses.InProgress || status === PulseIssueStatuses.Review,
    );
    const stuck = inWork
      .filter((issue) => issue.blocked || issue.stale)
      .toSorted((a, b) => Number(b.blocked) - Number(a.blocked) || a.number - b.number);
    const value = toShare(1 - stuck.length / Math.max(1, inWork.length) / config.stuckShareLimit);
    return new FlowComponent(config.flowWeight, value, stuck, quietDays);
  }

  get stuckIssueIds(): readonly string[] {
    return this.stuck.map(({ id }) => id);
  }

  reason(): FlowReason | null {
    if (this.stuck.length === 0) return null;
    const issues = this.stuck.map(({ id, number, title, blocked }) => ({
      id,
      number,
      title,
      state: blocked ? PulseStuckStates.Blocked : PulseStuckStates.Stale,
    }));
    return new FlowReason(this.quietDays, issues);
  }
}
