import type { PulseConfig } from './pulse-config.js';
import { PulseComponent, PulseComponentKinds } from './pulse-component.js';
import { type PulseIssue, PulseIssueStatuses } from './pulse-issue.js';
import { WipReason } from './pulse-reason.js';

/** How many of the assignees of the sprint have too much in progress. */
export class WipComponent extends PulseComponent {
  readonly kind = PulseComponentKinds.Wip;

  private constructor(
    weight: number,
    value: number,
    readonly overloadedAssigneeIds: readonly string[],
    private readonly limit: number,
  ) {
    super(weight, value);
  }

  static of(issues: readonly PulseIssue[], config: PulseConfig): WipComponent {
    const inProgress = new Map<string, number>();
    for (const { assigneeId, status } of issues) {
      if (assigneeId === null) continue;
      const counted = status === PulseIssueStatuses.InProgress ? 1 : 0;
      inProgress.set(assigneeId, (inProgress.get(assigneeId) ?? 0) + counted);
    }
    const overloaded = [...inProgress]
      .filter(([, count]) => count > config.wipLimit)
      .map(([assigneeId]) => assigneeId);
    const value = 1 - overloaded.length / Math.max(1, inProgress.size);
    return new WipComponent(config.wipWeight, value, overloaded, config.wipLimit);
  }

  reason(): WipReason | null {
    const people = this.overloadedAssigneeIds.length;
    return people === 0 ? null : new WipReason(people, this.limit);
  }
}
