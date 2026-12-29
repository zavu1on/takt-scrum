import { describe, expect, it } from 'vitest';
import {
  IssueAddedToSprint,
  IssueEstimateChangedInSprint,
  IssueRemovedFromSprint,
  type SprintScopeChange,
} from './sprint-scope-change.js';
import { SprintScopeItem } from './sprint-scope-item.js';
import { SprintStays } from './sprint-stays.js';

const STARTED_AT = new Date('2027-01-04T07:00:00Z');
const COMPLETED_AT = new Date('2027-01-15T12:00:00Z');

const aCommittedItem = (issueId: string) =>
  SprintScopeItem.restore({
    sprintId: 'sprint-1',
    issueId,
    organizationId: 'org-1',
    addedAt: STARTED_AT,
    removedAt: null,
    committed: true,
    pointsAtAdd: null,
    outcome: null,
  });

const entry = (issueId: string, at: string) => ({
  id: `change-${issueId}-${at}`,
  organizationId: 'org-1',
  sprintId: 'sprint-1',
  issueId,
  actorId: 'user-1',
  occurredAt: new Date(at),
});
const added = (issueId: string, at: string) => IssueAddedToSprint.of(entry(issueId, at), null);
const removed = (issueId: string, at: string) =>
  IssueRemovedFromSprint.of(entry(issueId, at), null);

const staysOf = (items: SprintScopeItem[], ...changes: SprintScopeChange[]) =>
  SprintStays.of({ items, changes, startedAt: STARTED_AT, completedAt: COMPLETED_AT });

describe('SprintStays', () => {
  it('keeps an issue of the commitment in the sprint from the start to the completion', () => {
    const stays = SprintStays.of({
      items: [aCommittedItem('issue-1')],
      changes: [],
      startedAt: STARTED_AT,
      completedAt: COMPLETED_AT,
    });

    expect(stays).toEqual([{ issueId: 'issue-1', from: STARTED_AT, to: COMPLETED_AT }]);
  });

  it('starts the stay of an issue added after the start when it was added', () => {
    expect(staysOf([], added('issue-1', '2027-01-11T09:00:00Z'))).toEqual([
      { issueId: 'issue-1', from: new Date('2027-01-11T09:00:00Z'), to: COMPLETED_AT },
    ]);
  });

  it('gives an issue that was removed and returned two stays', () => {
    // The log comes from the newest entry to the oldest.
    const stays = staysOf(
      [aCommittedItem('issue-1')],
      added('issue-1', '2027-01-14T09:00:00Z'),
      removed('issue-1', '2027-01-06T09:00:00Z'),
    );

    expect(stays).toEqual([
      { issueId: 'issue-1', from: STARTED_AT, to: new Date('2027-01-06T09:00:00Z') },
      { issueId: 'issue-1', from: new Date('2027-01-14T09:00:00Z'), to: COMPLETED_AT },
    ]);
  });

  it('takes no time from an estimate change', () => {
    const change = IssueEstimateChangedInSprint.of(entry('issue-1', '2027-01-06T09:00:00Z'), 3, 5);

    expect(staysOf([aCommittedItem('issue-1')], change)).toEqual([
      { issueId: 'issue-1', from: STARTED_AT, to: COMPLETED_AT },
    ]);
  });
});
