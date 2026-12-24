import { describe, expect, it } from 'vitest';
import { myIssuesResponseSchema } from '../index.js';

const inSprint = {
  id: '0190a1b2-0000-7000-8000-000000000001',
  key: 'TKT-1',
  number: 1,
  type: 'story',
  title: 'Форма входа',
  status: 'in_progress',
  priority: 'high',
  storyPoints: 5,
  blocker: null,
  projectKey: 'TKT',
  activeSprint: { number: 1, name: 'Спринт 1' },
};
const fromBacklog = {
  ...inSprint,
  id: '0190a1b2-0000-7000-8000-000000000002',
  key: 'WEB-1',
  status: 'todo',
  storyPoints: null,
  projectKey: 'WEB',
  activeSprint: null,
};

describe('myIssuesResponseSchema', () => {
  it('accepts an issue of an active sprint and keeps its project and sprint', () => {
    const response = { issues: [inSprint] };
    expect(myIssuesResponseSchema.safeParse(response).data).toEqual(response);
  });

  it('accepts a blocked issue without an active sprint', () => {
    const blocked = {
      ...fromBacklog,
      blocker: { reason: 'Ждём доступ', blockingIssue: null },
    };
    const response = { issues: [blocked] };
    expect(myIssuesResponseSchema.safeParse(response).data).toEqual(response);
  });

  it('accepts an empty list', () => {
    expect(myIssuesResponseSchema.safeParse({ issues: [] }).data).toEqual({ issues: [] });
  });

  it.each(['projectKey', 'activeSprint'])('rejects an issue without %s', (field) => {
    const issue: Record<string, unknown> = { ...inSprint };
    delete issue[field];
    expect(myIssuesResponseSchema.safeParse({ issues: [issue] }).success).toBe(false);
  });

  it.each([
    { number: 0, name: 'Спринт 1' },
    { number: 1.5, name: 'Спринт 1' },
    { name: 'Спринт 1' },
    { number: 1 },
  ])('rejects the active sprint %o', (activeSprint) => {
    const response = { issues: [{ ...inSprint, activeSprint }] };
    expect(myIssuesResponseSchema.safeParse(response).success).toBe(false);
  });

  it('rejects a response without issues', () => {
    expect(myIssuesResponseSchema.safeParse({}).success).toBe(false);
  });
});
