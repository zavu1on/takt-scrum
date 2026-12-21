import { describe, expect, it } from 'vitest';
import {
  IssueAddedToSprintEvent,
  IssueEventTypes,
  IssueRemovedFromSprintEvent,
} from '../domain/issue-event.js';
import { issueEventMapper, type IssueEventRow } from './issue-event.mapper.js';

const base = {
  id: 'event-1',
  organizationId: 'org-1',
  projectId: 'project-1',
  issueId: 'issue-1',
  actorId: 'user-1',
  occurredAt: new Date('2027-01-06T09:00:00Z'),
};
const sprint = { id: 'sprint-1', name: 'Спринт 1' };

const rowOf = (type: string, payload: unknown): IssueEventRow => ({
  id: base.id,
  organizationId: base.organizationId,
  projectId: base.projectId,
  issueId: base.issueId,
  actorId: base.actorId,
  type,
  payload,
  createdAt: base.occurredAt,
});

describe('Issue event mapper for sprint events', () => {
  it('writes the sprint snapshot of an issue added to the active sprint', () => {
    const row = issueEventMapper.toRow(IssueAddedToSprintEvent.of(base, sprint));
    expect(row.type).toBe('issue_sprint_added');
    expect(row.payload).toEqual({ sprint });
  });

  it('writes the sprint snapshot of an issue removed from the active sprint', () => {
    const row = issueEventMapper.toRow(IssueRemovedFromSprintEvent.of(base, sprint));
    expect(row.type).toBe('issue_sprint_removed');
    expect(row.payload).toEqual({ sprint });
  });

  it('reads an issue added to the active sprint', () => {
    const event = issueEventMapper.toEvent(rowOf(IssueEventTypes.IssueSprintAdded, { sprint }));
    expect(event).toBeInstanceOf(IssueAddedToSprintEvent);
    expect((event as IssueAddedToSprintEvent).sprint).toEqual(sprint);
    expect(event.actorId).toBe('user-1');
  });

  it('reads an issue removed from the active sprint', () => {
    const event = issueEventMapper.toEvent(rowOf(IssueEventTypes.IssueSprintRemoved, { sprint }));
    expect(event).toBeInstanceOf(IssueRemovedFromSprintEvent);
    expect((event as IssueRemovedFromSprintEvent).sprint).toEqual(sprint);
  });

  it.each([IssueEventTypes.IssueSprintAdded, IssueEventTypes.IssueSprintRemoved])(
    'rejects a %s payload without a sprint',
    (type) => {
      expect(() => issueEventMapper.toEvent(rowOf(type, {}))).toThrow('Invalid activity event');
      expect(() => issueEventMapper.toEvent(rowOf(type, { sprint: { id: 'sprint-1' } }))).toThrow(
        'Invalid activity event',
      );
    },
  );
});
