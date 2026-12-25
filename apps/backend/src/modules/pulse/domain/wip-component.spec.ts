import { describe, expect, it } from 'vitest';
import { aPulseIssue } from '../testing/pulse.factory.js';
import { PulseConfig } from './pulse-config.js';
import { type PulseIssue, PulseIssueStatuses } from './pulse-issue.js';
import { WipComponent } from './wip-component.js';

const assigned = (assigneeId: string | null, status = PulseIssueStatuses.InProgress) =>
  aPulseIssue({ assigneeId, status });

function wip(issues: PulseIssue[]): WipComponent {
  return WipComponent.of(issues, PulseConfig.default());
}

describe('Work in progress load', () => {
  it('falls with the share of assignees who have more than 2 issues in progress', () => {
    const component = wip([
      assigned('boris'),
      assigned('boris'),
      assigned('boris'),
      assigned('vera', PulseIssueStatuses.Done),
    ]);

    expect(component.overloadedAssigneeIds).toEqual(['boris']);
    expect(component.value).toBe(0.5);
  });

  it('does not count 2 issues in progress as overload, whatever is in review', () => {
    const component = wip([
      assigned('boris'),
      assigned('boris'),
      assigned('boris', PulseIssueStatuses.Review),
      assigned('boris', PulseIssueStatuses.Review),
    ]);

    expect(component.value).toBe(1);
  });

  it('does not count issues without an assignee', () => {
    const component = wip(Array.from({ length: 5 }, () => assigned(null)));

    expect(component.overloadedAssigneeIds).toEqual([]);
    expect(component.value).toBe(1);
  });

  it('gives 1 to a sprint without issues', () => {
    expect(wip([]).value).toBe(1);
  });

  it('explains itself with the number of overloaded people and the limit', () => {
    const component = wip([
      assigned('boris'),
      assigned('boris'),
      assigned('boris'),
      assigned('vera'),
    ]);

    expect(component.reason()).toEqual({ kind: 'wip', people: 1, limit: 2 });
  });

  it('has no reason when nobody is overloaded', () => {
    expect(wip([assigned('boris')]).reason()).toBeNull();
  });
});
