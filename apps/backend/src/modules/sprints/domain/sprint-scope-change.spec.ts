import { describe, expect, it } from 'vitest';
import {
  IssueAddedToSprint,
  IssueEstimateChangedInSprint,
  IssueRemovedFromSprint,
  SprintScopeChangeKinds,
  type SprintScopeChangeBase,
} from './sprint-scope-change.js';

const base: SprintScopeChangeBase = {
  id: 'change-1',
  organizationId: 'org-1',
  sprintId: 'sprint-1',
  issueId: 'issue-1',
  actorId: 'user-1',
  occurredAt: new Date('2027-01-06T09:00:00Z'),
};

describe('Sprint scope change', () => {
  it('records an issue added with its estimate', () => {
    const change = IssueAddedToSprint.of(base, 3);
    expect(change.kind).toBe(SprintScopeChangeKinds.Added);
    expect(change.pointsBefore).toBeNull();
    expect(change.pointsAfter).toBe(3);
    expect(change.issueId).toBe('issue-1');
    expect(change.occurredAt).toEqual(base.occurredAt);
  });

  it('records an issue added without an estimate as an addition, not an estimate change', () => {
    const change = IssueAddedToSprint.of(base, null);
    expect(change.kind).toBe(SprintScopeChangeKinds.Added);
    expect(change.pointsBefore).toBeNull();
    expect(change.pointsAfter).toBeNull();
  });

  it('records an issue removed with its estimate', () => {
    const change = IssueRemovedFromSprint.of(base, 5);
    expect(change.kind).toBe(SprintScopeChangeKinds.Removed);
    expect(change.pointsBefore).toBe(5);
    expect(change.pointsAfter).toBeNull();
  });

  it('records an estimate that grows', () => {
    const change = IssueEstimateChangedInSprint.of(base, 3, 5);
    expect(change.kind).toBe(SprintScopeChangeKinds.EstimateChanged);
    expect(change.pointsBefore).toBe(3);
    expect(change.pointsAfter).toBe(5);
  });

  it('records an estimate that is cleared', () => {
    const change = IssueEstimateChangedInSprint.of(base, 3, null);
    expect(change.pointsBefore).toBe(3);
    expect(change.pointsAfter).toBeNull();
  });
});
