import { type PulseIssue, PulseIssueStatuses } from '../domain/pulse-issue.js';
import { type ScopeLogEntry, ScopeLogKinds } from '../domain/scope-log.js';

let sequence = 0;

/** A free, moving issue in `todo` with no estimate and no assignee. */
export function aPulseIssue(overrides: Partial<PulseIssue> = {}): PulseIssue {
  sequence += 1;
  return {
    id: `issue-${sequence}`,
    number: sequence,
    title: `Issue ${sequence}`,
    storyPoints: null,
    status: PulseIssueStatuses.Todo,
    assigneeId: null,
    blocked: false,
    stale: false,
    ...overrides,
  };
}

/** Entries of the scope log of a sprint. */
export const scopeLog = {
  added: (issueId: string, points: number | null): ScopeLogEntry => ({
    issueId,
    kind: ScopeLogKinds.Added,
    pointsBefore: null,
    pointsAfter: points,
  }),
  removed: (issueId: string, points: number | null): ScopeLogEntry => ({
    issueId,
    kind: ScopeLogKinds.Removed,
    pointsBefore: points,
    pointsAfter: null,
  }),
  estimated: (issueId: string, from: number | null, to: number | null): ScopeLogEntry => ({
    issueId,
    kind: ScopeLogKinds.EstimateChanged,
    pointsBefore: from,
    pointsAfter: to,
  }),
};
