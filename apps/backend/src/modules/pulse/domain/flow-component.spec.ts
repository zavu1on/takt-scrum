import { describe, expect, it } from 'vitest';
import { aPulseIssue } from '../testing/pulse.factory.js';
import { FlowComponent } from './flow-component.js';
import { PulseConfig } from './pulse-config.js';
import { type PulseIssue, PulseIssueStatuses } from './pulse-issue.js';

const inProgress = (overrides: Partial<PulseIssue> = {}) =>
  aPulseIssue({ status: PulseIssueStatuses.InProgress, ...overrides });
const inReview = (overrides: Partial<PulseIssue> = {}) =>
  aPulseIssue({ status: PulseIssueStatuses.Review, ...overrides });

function flow(issues: PulseIssue[]): FlowComponent {
  return FlowComponent.of(issues, PulseConfig.default());
}

describe('Blockers and stale work', () => {
  it('counts an issue that is both blocked and stale once: one stuck of four gives a half', () => {
    const stuck = inProgress({ blocked: true, stale: true });

    const component = flow([stuck, inProgress(), inReview(), inReview()]);

    expect(component.stuckIssueIds).toEqual([stuck.id]);
    expect(component.value).toBe(0.5);
  });

  it('gives 0 when half of the work in progress is blocked or stale', () => {
    const component = flow([
      inProgress({ blocked: true }),
      inReview({ stale: true }),
      inProgress(),
      inReview(),
    ]);

    expect(component.value).toBe(0);
  });

  it('does not count a blocked issue that is not in progress or review', () => {
    const blockedTodo = aPulseIssue({ status: PulseIssueStatuses.Todo, blocked: true });

    const component = flow([blockedTodo, inProgress()]);

    expect(component.stuckIssueIds).toEqual([]);
    expect(component.value).toBe(1);
  });

  it('gives 1 when nothing is in progress or review', () => {
    const component = flow([
      aPulseIssue({ status: PulseIssueStatuses.Todo }),
      aPulseIssue({ status: PulseIssueStatuses.Done }),
    ]);

    expect(component.value).toBe(1);
  });
});
