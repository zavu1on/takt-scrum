import { describe, expect, it } from 'vitest';
import { sprintHistoryResponseSchema } from '../index.js';

const sprint = {
  id: '3f6f1c2e-8a4b-4d5e-9c1a-2b3c4d5e6f70',
  number: 1,
  name: 'Спринт 1',
  status: 'completed',
  goal: 'Запустить онбординг',
  committedPoints: 8,
  startDate: '2027-01-04',
  endDate: '2027-01-17',
};

describe('sprintHistoryResponseSchema', () => {
  it('accepts a completed sprint with 5 completed points', () => {
    const response = { sprints: [{ sprint, completedPoints: 5 }] };
    const result = sprintHistoryResponseSchema.safeParse(response);
    expect(result.success && result.data).toEqual(response);
  });

  it('accepts a sprint without completed points', () => {
    const response = { sprints: [{ sprint, completedPoints: null }] };
    expect(sprintHistoryResponseSchema.safeParse(response).success).toBe(true);
  });

  it('rejects negative completed points', () => {
    const response = { sprints: [{ sprint, completedPoints: -1 }] };
    expect(sprintHistoryResponseSchema.safeParse(response).success).toBe(false);
  });

  it('rejects fractional completed points', () => {
    const response = { sprints: [{ sprint, completedPoints: 2.5 }] };
    expect(sprintHistoryResponseSchema.safeParse(response).success).toBe(false);
  });

  it('accepts an empty list', () => {
    expect(sprintHistoryResponseSchema.safeParse({ sprints: [] }).success).toBe(true);
  });

  it('rejects an item without completed points', () => {
    expect(sprintHistoryResponseSchema.safeParse({ sprints: [{ sprint }] }).success).toBe(false);
  });

  it('rejects an item without the sprint', () => {
    const response = { sprints: [{ completedPoints: 5 }] };
    expect(sprintHistoryResponseSchema.safeParse(response).success).toBe(false);
  });

  it('rejects a response without sprints', () => {
    expect(sprintHistoryResponseSchema.safeParse({}).success).toBe(false);
  });
});
