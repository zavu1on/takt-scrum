import { describe, expect, it } from 'vitest';
import type { IssueHistoryCard } from '../application/use-cases/get-issue-history.use-case.js';
import { IssueAddedToSprintEvent, IssueRemovedFromSprintEvent } from '../domain/issue-event.js';
import { toIssueHistoryResponse } from './issue-history.mapper.js';

const base = {
  id: '0190a000-0000-7000-8000-000000000001',
  organizationId: 'org-1',
  projectId: 'project-1',
  issueId: 'issue-1',
  actorId: '0190a000-0000-7000-8000-0000000000a1',
  occurredAt: new Date('2027-01-06T09:00:00Z'),
};
const sprint = { id: '0190a000-0000-7000-8000-0000000000b1', name: 'Спринт 1' };
const actor = { userId: base.actorId, name: 'Анна', avatarUrl: null, formerMember: false };

const cardOf = (event: IssueHistoryCard['event']): IssueHistoryCard => ({
  event,
  actor,
  assignees: new Map(),
});

describe('Issue history mapper for sprint events', () => {
  it('shows an issue added to the active sprint with the sprint and the author', () => {
    const [entry] = toIssueHistoryResponse([cardOf(IssueAddedToSprintEvent.of(base, sprint))]);
    expect(entry).toMatchObject({ kind: 'sprintAdded', sprint, actor });
  });

  it('shows an issue removed from the active sprint with the sprint and the author', () => {
    const [entry] = toIssueHistoryResponse([cardOf(IssueRemovedFromSprintEvent.of(base, sprint))]);
    expect(entry).toMatchObject({ kind: 'sprintRemoved', sprint, actor });
  });
});
