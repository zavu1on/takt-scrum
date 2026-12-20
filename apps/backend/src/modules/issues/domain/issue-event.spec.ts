import { describe, expect, it } from 'vitest';
import {
  IssueContentChange,
  IssueFields,
  IssueLabelsChange,
  IssueValueChange,
} from './issue-change.js';
import {
  IssueBlockedEvent,
  IssueCreatedEvent,
  IssueDeletedEvent,
  IssueEventContentChange,
  IssueEventEpicChange,
  IssueEventLabelsChange,
  IssueEventTypes,
  IssueEventValueChange,
  IssueUnblockedEvent,
  IssueUpdatedEvent,
  MissingSnapshotError,
} from './issue-event.js';
import { IssuePriorities } from './issue-enums.js';

const base = {
  id: 'event-1',
  organizationId: 'org-1',
  projectId: 'project-1',
  issueId: 'issue-1',
  actorId: 'user-1',
  occurredAt: new Date('2026-12-15T10:00:00Z'),
};
const NO_SNAPSHOTS = { epics: [], labels: [] };

describe('Issue event', () => {
  it('records the creation of an issue with its author and time', () => {
    const event = IssueCreatedEvent.of(base);
    expect(event.type).toBe(IssueEventTypes.IssueCreated);
    expect(event.actorId).toBe('user-1');
    expect(event.issueId).toBe('issue-1');
  });

  it('carries the old and the new value of a plain field', () => {
    const event = IssueUpdatedEvent.fromChange(
      new IssueValueChange(IssueFields.Priority, IssuePriorities.Medium, IssuePriorities.High),
      NO_SNAPSHOTS,
      base,
    );
    expect(event.type).toBe(IssueEventTypes.IssueUpdated);
    expect(event.change).toEqual(
      new IssueEventValueChange(IssueFields.Priority, IssuePriorities.Medium, IssuePriorities.High),
    );
  });

  it('carries the previous and the new assignee as user ids', () => {
    const event = IssueUpdatedEvent.fromChange(
      new IssueValueChange(IssueFields.Assignee, 'user-2', null),
      NO_SNAPSHOTS,
      base,
    );
    expect(event.change).toEqual(new IssueEventValueChange(IssueFields.Assignee, 'user-2', null));
  });

  it('carries the epic as a snapshot of id, key and title', () => {
    const epic = { id: 'epic-1', key: 'TKT-1', title: 'Платежи' };
    const event = IssueUpdatedEvent.fromChange(
      new IssueValueChange(IssueFields.Epic, null, 'epic-1'),
      { epics: [epic], labels: [] },
      base,
    );
    expect(event.change).toEqual(new IssueEventEpicChange(null, epic));
  });

  it('refuses an epic change without the snapshot of the epic', () => {
    expect(() =>
      IssueUpdatedEvent.fromChange(
        new IssueValueChange(IssueFields.Epic, null, 'epic-1'),
        NO_SNAPSHOTS,
        base,
      ),
    ).toThrow(MissingSnapshotError);
  });

  it('carries added and removed labels as snapshots of id, name and color', () => {
    const a = { id: 'a', name: 'Бэкенд', color: '#112233' };
    const b = { id: 'b', name: 'Баг', color: '#445566' };
    const event = IssueUpdatedEvent.fromChange(
      new IssueLabelsChange(['a'], ['b']),
      { epics: [], labels: [a, b] },
      base,
    );
    expect(event.change).toEqual(new IssueEventLabelsChange([a], [b]));
  });

  it('refuses a labels change without the snapshot of a label', () => {
    expect(() =>
      IssueUpdatedEvent.fromChange(new IssueLabelsChange(['a'], []), NO_SNAPSHOTS, base),
    ).toThrow(MissingSnapshotError);
  });

  it('carries only the field for a change of the description', () => {
    const event = IssueUpdatedEvent.fromChange(
      new IssueContentChange(IssueFields.Description),
      NO_SNAPSHOTS,
      base,
    );
    expect(event.change).toEqual(new IssueEventContentChange(IssueFields.Description));
  });
});

describe('Issue blocking events', () => {
  it('records a block with the reason and a snapshot of the blocking issue', () => {
    const event = IssueBlockedEvent.of(base, 'Ждём API', {
      id: 'issue-2',
      key: 'TKT-2',
      title: 'API',
    });
    expect(event.type).toBe(IssueEventTypes.IssueBlocked);
    expect(event.reason).toBe('Ждём API');
    expect(event.blockingIssue).toEqual({ id: 'issue-2', key: 'TKT-2', title: 'API' });
    expect(event.actorId).toBe('user-1');
  });

  it('records a block without a blocking issue', () => {
    const event = IssueBlockedEvent.of(base, 'Ждём', null);
    expect(event.blockingIssue).toBeNull();
  });

  it('records the removal of a block', () => {
    const event = IssueUnblockedEvent.of(base);
    expect(event.type).toBe(IssueEventTypes.IssueUnblocked);
    expect(event.issueId).toBe('issue-1');
  });

  it('records the deletion of an issue with the time of the deletion', () => {
    const event = IssueDeletedEvent.of(base);
    expect(event.type).toBe(IssueEventTypes.IssueDeleted);
    expect(event.occurredAt).toEqual(new Date('2026-12-15T10:00:00Z'));
  });
});
