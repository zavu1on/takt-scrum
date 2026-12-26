import { describe, expect, it } from 'vitest';
import { activeSprintsResponseSchema } from '../index.js';

const takt = {
  project: { key: 'TKT', name: 'Takt' },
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
  progress: { issues: 3, doneIssues: 1, points: 8, donePoints: 5, unestimatedIssues: 0 },
  pulse: { score: 79, zone: 'skip' },
};
const web = {
  project: { key: 'WEB', name: 'Сайт' },
  sprint: {
    ...takt.sprint,
    id: '0190a1b2-0000-7000-8000-000000000002',
    number: 4,
    name: 'Спринт 4',
  },
  progress: { issues: 0, doneIssues: 0, points: 0, donePoints: 0, unestimatedIssues: 0 },
  pulse: { score: 100, zone: 'steady' },
};

describe('activeSprintsResponseSchema', () => {
  it('accepts the sprints of two projects with their progress and pulse', () => {
    const response = { sprints: [takt, web] };
    expect(activeSprintsResponseSchema.safeParse(response).data).toEqual(response);
  });

  it('accepts an empty list', () => {
    expect(activeSprintsResponseSchema.safeParse({ sprints: [] }).data).toEqual({ sprints: [] });
  });

  it.each(['project', 'sprint', 'progress', 'pulse'])('rejects a sprint without %s', (field) => {
    const card: Record<string, unknown> = { ...takt };
    delete card[field];
    expect(activeSprintsResponseSchema.safeParse({ sprints: [card] }).success).toBe(false);
  });

  it.each(['key', 'name'])('rejects a project without %s', (field) => {
    const project: Record<string, unknown> = { ...takt.project };
    delete project[field];
    const response = { sprints: [{ ...takt, project }] };
    expect(activeSprintsResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each([null, {}])('rejects the empty progress %o', (progress) => {
    const response = { sprints: [{ ...takt, progress }] };
    expect(activeSprintsResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each([
    ['an empty pulse', null],
    ['a score of 101', { score: 101, zone: 'steady' }],
    ['an unknown zone', { score: 50, zone: 'flatline' }],
    ['a score without a zone', { score: 50 }],
    ['a zone without a score', { zone: 'skip' }],
  ])('rejects %s', (_, pulse) => {
    const response = { sprints: [{ ...takt, pulse }] };
    expect(activeSprintsResponseSchema.safeParse(response).success).toBe(false);
  });

  it('rejects a response without sprints', () => {
    expect(activeSprintsResponseSchema.safeParse({}).success).toBe(false);
  });
});
