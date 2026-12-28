import { describe, expect, it } from 'vitest';
import { sprintOverviewResponseSchema } from '../index.js';

const progress = { issues: 3, doneIssues: 1, points: 8, donePoints: 3, unestimatedIssues: 1 };
const active = {
  sprint: {
    id: '0190a1b2-0000-7000-8000-000000000001',
    number: 1,
    name: 'Спринт 1',
    status: 'active',
    goal: 'Запустить онбординг',
    committedPoints: 8,
    startDate: '2027-01-04',
    endDate: '2027-01-17',
  },
  completedPoints: null,
  finalPulse: null,
  progress,
  report: null,
  velocity: null,
  velocitySprints: 0,
  scopeChanges: [],
};

const anna = { userId: 'anna', name: 'Анна', avatarUrl: null };
const boris = { userId: 'boris', name: 'Борис', avatarUrl: 'https://example.test/boris.png' };
const added = {
  id: '0190a1b2-0000-7000-8000-000000000011',
  kind: 'added',
  issue: { key: 'TKT-3', title: 'Третья', deleted: false },
  pointsBefore: null,
  pointsAfter: 3,
  actor: anna,
  occurredAt: '2027-01-05T10:00:00.000Z',
};
const estimateChanged = {
  ...added,
  id: '0190a1b2-0000-7000-8000-000000000012',
  kind: 'estimate_changed',
  issue: { key: 'TKT-2', title: 'Вторая', deleted: true },
  pointsBefore: 3,
  pointsAfter: 5,
  actor: boris,
};
const removed = {
  ...added,
  id: '0190a1b2-0000-7000-8000-000000000013',
  kind: 'removed',
  issue: { key: 'TKT-1', title: 'Первая', deleted: false },
  pointsBefore: 5,
  pointsAfter: null,
};
const withChanges = (scopeChanges: unknown[]) => ({ ...active, scopeChanges });

describe('sprintOverviewResponseSchema', () => {
  it('accepts an active sprint', () => {
    expect(sprintOverviewResponseSchema.safeParse(active).data).toEqual(active);
  });

  it('accepts a completed sprint with completed points, final pulse and no progress', () => {
    const completed = {
      ...active,
      sprint: { ...active.sprint, status: 'completed' },
      completedPoints: 5,
      finalPulse: { score: 76, zone: 'skip' },
      progress: null,
      velocity: 20.5,
    };
    expect(sprintOverviewResponseSchema.safeParse(completed).data).toEqual(completed);
  });

  it('accepts a completed sprint that was finished without a final pulse', () => {
    const completed = {
      ...active,
      sprint: { ...active.sprint, status: 'completed' },
      completedPoints: 5,
      progress: null,
    };
    expect(sprintOverviewResponseSchema.safeParse(completed).data).toEqual(completed);
  });

  it.each([
    ['an empty pulse object', {}],
    ['a score of 101', { score: 101, zone: 'steady' }],
    ['an unknown zone', { score: 50, zone: 'flatline' }],
    ['a score without a zone', { score: 50 }],
    ['a zone without a score', { zone: 'skip' }],
  ])('rejects a final pulse with %s', (_, finalPulse) => {
    const response = { ...active, finalPulse };
    expect(sprintOverviewResponseSchema.safeParse(response).success).toBe(false);
  });

  it('accepts scope changes of the three kinds', () => {
    const response = withChanges([removed, estimateChanged, added]);
    expect(sprintOverviewResponseSchema.safeParse(response).data).toEqual(response);
  });

  it('accepts a scope change whose author deleted the account', () => {
    const response = withChanges([{ ...added, actor: null }]);
    expect(sprintOverviewResponseSchema.safeParse(response).data).toEqual(response);
  });

  it('rejects an unknown kind of scope change', () => {
    const response = withChanges([{ ...added, kind: 'moved' }]);
    expect(sprintOverviewResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each(['issues', 'doneIssues', 'points', 'donePoints', 'unestimatedIssues'])(
    'rejects a negative or fractional progress.%s',
    (field) => {
      for (const value of [-1, 1.5]) {
        const response = { ...active, progress: { ...progress, [field]: value } };
        expect(sprintOverviewResponseSchema.safeParse(response).success).toBe(false);
      }
    },
  );

  it('rejects negative or fractional completed points', () => {
    for (const completedPoints of [-1, 1.5]) {
      const response = { ...active, completedPoints };
      expect(sprintOverviewResponseSchema.safeParse(response).success).toBe(false);
    }
  });

  it.each([0, 3])('keeps velocitySprints %s', (velocitySprints) => {
    const response = { ...active, velocitySprints };
    expect(sprintOverviewResponseSchema.safeParse(response).data?.velocitySprints).toBe(
      velocitySprints,
    );
  });

  it.each([-1, 1.5])('rejects velocitySprints %s', (velocitySprints) => {
    const response = { ...active, velocitySprints };
    expect(sprintOverviewResponseSchema.safeParse(response).success).toBe(false);
  });

  it('rejects a negative velocity', () => {
    const response = { ...active, velocity: -1 };
    expect(sprintOverviewResponseSchema.safeParse(response).success).toBe(false);
  });

  it('rejects a scope change with a non-UUID id', () => {
    const response = withChanges([{ ...added, id: 'abc' }]);
    expect(sprintOverviewResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each(['pointsBefore', 'pointsAfter'])(
    'rejects a %s of a scope change outside the estimate scale',
    (field) => {
      const response = withChanges([{ ...added, [field]: 4 }]);
      expect(sprintOverviewResponseSchema.safeParse(response).success).toBe(false);
    },
  );

  it.each(['id', 'kind', 'issue', 'pointsBefore', 'pointsAfter', 'actor', 'occurredAt'])(
    'rejects a scope change without %s',
    (field) => {
      const change: Record<string, unknown> = { ...added };
      delete change[field];
      const response = withChanges([change]);
      expect(sprintOverviewResponseSchema.safeParse(response).success).toBe(false);
    },
  );

  it.each(['key', 'title', 'deleted'])('rejects a scope change without issue.%s', (field) => {
    const issue: Record<string, unknown> = { ...added.issue };
    delete issue[field];
    const response = withChanges([{ ...added, issue }]);
    expect(sprintOverviewResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each(['pointsBefore', 'pointsAfter'])('rejects a negative %s of a scope change', (field) => {
    const response = withChanges([{ ...added, [field]: -1 }]);
    expect(sprintOverviewResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each([
    'progress',
    'completedPoints',
    'finalPulse',
    'velocity',
    'velocitySprints',
    'scopeChanges',
  ])('rejects a response without %s', (field) => {
    const response: Record<string, unknown> = { ...active };
    delete response[field];
    expect(sprintOverviewResponseSchema.safeParse(response).success).toBe(false);
  });
});
