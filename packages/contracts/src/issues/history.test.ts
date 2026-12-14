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
