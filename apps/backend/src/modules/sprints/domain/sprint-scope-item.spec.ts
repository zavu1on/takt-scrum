import { describe, expect, it } from 'vitest';
import { SprintScopeItem, SprintScopeOutcomes } from './sprint-scope-item.js';
import { IssueAlreadyInSprintScopeError, IssueNotInSprintScopeError } from './sprints.errors.js';

const added = new Date('2027-01-06T09:00:00Z');
const removed = new Date('2027-01-07T10:00:00Z');

const aCommittedItem = () =>
  SprintScopeItem.restore({
    sprintId: 'sprint-1',
    issueId: 'issue-1',
    organizationId: 'org-1',
    addedAt: new Date('2027-01-04T08:00:00Z'),
    removedAt: null,
    committed: true,
    pointsAtAdd: 5,
    outcome: null,
  });

describe('Sprint scope item', () => {
  it('is not committed when an issue is added after the start', () => {
    const item = SprintScopeItem.addAfterStart({
      sprintId: 'sprint-1',
      issueId: 'issue-1',
      organizationId: 'org-1',
      points: 3,
      at: added,
    });
    expect(item.committed).toBe(false);
    expect(item.addedAt).toEqual(added);
    expect(item.pointsAtAdd).toBe(3);
    expect(item.removedAt).toBeNull();
    expect(item.outcome).toBeNull();
  });

  it('keeps an empty estimate of an issue added after the start', () => {
    const item = SprintScopeItem.addAfterStart({
      sprintId: 'sprint-1',
      issueId: 'issue-1',
      organizationId: 'org-1',
      points: null,
      at: added,
    });
    expect(item.pointsAtAdd).toBeNull();
  });

  it('marks a removed issue with the time and the removed outcome and keeps what it committed', () => {
    const item = aCommittedItem();
    item.remove(removed);
    expect(item.removedAt).toEqual(removed);
    expect(item.outcome).toBe(SprintScopeOutcomes.Removed);
    expect(item.committed).toBe(true);
    expect(item.pointsAtAdd).toBe(5);
  });

  it('does not remove an issue that is already removed', () => {
    const item = aCommittedItem();
    item.remove(removed);
    expect(() => item.remove(new Date('2027-01-08T10:00:00Z'))).toThrow(IssueNotInSprintScopeError);
  });

  it('clears the removal when the issue returns and keeps the first addition', () => {
    const item = aCommittedItem();
    item.remove(removed);
    item.readd();
    expect(item.removedAt).toBeNull();
    expect(item.outcome).toBeNull();
    expect(item.addedAt).toEqual(new Date('2027-01-04T08:00:00Z'));
    expect(item.pointsAtAdd).toBe(5);
    expect(item.committed).toBe(true);
  });

  it('does not add an issue that is still in the scope again', () => {
    expect(() => aCommittedItem().readd()).toThrow(IssueAlreadyInSprintScopeError);
  });
});
