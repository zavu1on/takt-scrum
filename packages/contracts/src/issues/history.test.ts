import { describe, expect, it } from 'vitest';
import { issueHistoryEntrySchema, issueHistoryResponseSchema } from './history.js';

const base = {
  id: '3f2b8c1e-5a4d-4c7e-9b1a-2d6e8f0a1b3c',
  createdAt: '2026-12-14T10:00:00.000Z',
  actor: { userId: 'u1', name: 'Anna', avatarUrl: null, formerMember: false },
};

describe('issueHistoryEntrySchema', () => {
  it('accepts a creation entry', () => {
    expect(issueHistoryEntrySchema.safeParse({ ...base, kind: 'created' }).success).toBe(true);
  });
});

const label = { id: '7c1d9a52-0b3e-4f6a-8d2c-5e4f3a2b1c0d', name: 'bug', color: 'red' };
const epic = { id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d', key: 'TKT-2', title: 'Onboarding' };
const updated = (change: unknown, over: object = {}) => ({
  ...base,
  kind: 'updated',
  change,
  ...over,
});
const ok = (v: unknown) => issueHistoryEntrySchema.safeParse(v).success;

describe('issueHistoryEntrySchema updated entries', () => {
  it('accepts a priority change', () => {
    expect(ok(updated({ field: 'priority', from: 'medium', to: 'high' }))).toBe(true);
  });

  it('accepts story points cleared to null', () => {
    expect(ok(updated({ field: 'storyPoints', from: 3, to: null }))).toBe(true);
  });

  it('accepts an assignee set from null', () => {
    const to = { userId: 'u2', name: 'Vera', avatarUrl: null };
    expect(ok(updated({ field: 'assignee', from: null, to }))).toBe(true);
  });

  it('accepts a removed assignee without a directory record', () => {
    const from = { userId: 'u2', name: null, avatarUrl: null };
    expect(ok(updated({ field: 'assignee', from, to: null }))).toBe(true);
  });

  it('accepts an epic change with key and title', () => {
    expect(ok(updated({ field: 'epic', from: null, to: epic }))).toBe(true);
  });

  it('accepts labels added and removed', () => {
    expect(ok(updated({ field: 'labels', added: [label], removed: [] }))).toBe(true);
  });

  it('accepts description and criteria changes without values', () => {
    expect(ok(updated({ field: 'description' }))).toBe(true);
    expect(ok(updated({ field: 'acceptanceCriteria' }))).toBe(true);
  });

  it('accepts an entry without author', () => {
    expect(ok({ ...base, kind: 'created', actor: null })).toBe(true);
  });

  it('rejects an unknown field', () => {
    expect(ok(updated({ field: 'sprint', from: 'a', to: 'b' }))).toBe(false);
  });

  it('rejects a description change with values', () => {
    expect(ok(updated({ field: 'description', from: 'a', to: 'b' }))).toBe(false);
  });

  it('rejects a status outside the list', () => {
    expect(ok(updated({ field: 'status', from: 'todo', to: 'blocked' }))).toBe(false);
  });
});

describe('issueHistoryResponseSchema', () => {
  it('accepts entries in order and rejects a non-array', () => {
    const list = [{ ...base, kind: 'created' }, updated({ field: 'description' })];
    expect(issueHistoryResponseSchema.safeParse(list).success).toBe(true);
    expect(issueHistoryResponseSchema.safeParse({}).success).toBe(false);
  });
});

describe('issueHistoryEntrySchema blocking entries', () => {
  const blockingIssue = {
    id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
    key: 'TKT-2',
    title: 'Design',
  };
  const blocked = (blocker: unknown) => ({ ...base, kind: 'blocked', blocker });

  it('accepts a block with a linked issue and without one', () => {
    expect(ok(blocked({ reason: 'Ждём дизайн', blockingIssue }))).toBe(true);
    expect(ok(blocked({ reason: 'Ждём дизайн', blockingIssue: null }))).toBe(true);
  });

  it('accepts an unblock entry', () => {
    expect(ok({ ...base, kind: 'unblocked' })).toBe(true);
  });

  it('rejects a block without a reason or without a blocker', () => {
    expect(ok(blocked({ blockingIssue: null }))).toBe(false);
    expect(ok({ ...base, kind: 'blocked' })).toBe(false);
  });

  it('rejects an unblock entry with a blocker', () => {
    const blocker = { reason: 'Ждём дизайн', blockingIssue: null };
    expect(ok({ ...base, kind: 'unblocked', blocker })).toBe(false);
  });
});

describe('issueHistoryEntrySchema sprint entries', () => {
  const sprint = { id: '5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e', name: 'Спринт 1' };
  const entry = (kind: string, over: object = {}) => ({ ...base, kind, sprint, ...over });

  it.each(['sprintAdded', 'sprintRemoved'])('accepts a %s entry with a sprint', (kind) => {
    expect(ok(entry(kind))).toBe(true);
    expect(ok(entry(kind, { actor: null }))).toBe(true);
  });

  it.each(['sprintAdded', 'sprintRemoved'])('rejects a %s entry without a sprint', (kind) => {
    expect(ok({ ...base, kind })).toBe(false);
  });

  it('rejects a sprint without a name or with a non-UUID id', () => {
    expect(ok(entry('sprintAdded', { sprint: { id: sprint.id } }))).toBe(false);
    expect(ok(entry('sprintRemoved', { sprint: { id: 'sprint-1', name: 'Спринт 1' } }))).toBe(
      false,
    );
  });

  it('rejects an extra field on an entry', () => {
    expect(ok(entry('sprintAdded', { points: 3 }))).toBe(false);
  });

  it('rejects an extra field on a sprint', () => {
    expect(ok(entry('sprintAdded', { sprint: { ...sprint, state: 'active' } }))).toBe(false);
  });
});
