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

const finalPulse = { score: 76, zone: 'skip' };

describe('sprintHistoryResponseSchema', () => {
  it('accepts a sprint with a final pulse and a sprint completed without it', () => {
    const response = {
      sprints: [
        { sprint: { ...sprint, number: 2, name: 'Спринт 2' }, completedPoints: 5, finalPulse },
        { sprint, completedPoints: 5, finalPulse: null },
      ],
    };
    const result = sprintHistoryResponseSchema.safeParse(response);
    expect(result.data).toEqual(response);
  });

  it('rejects an item without the final pulse', () => {
    const response = { sprints: [{ sprint, completedPoints: 5 }] };
    expect(sprintHistoryResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each([
    ['an empty pulse object', {}],
    ['a score of 101', { score: 101, zone: 'steady' }],
    ['an unknown zone', { score: 50, zone: 'flatline' }],
    ['a score without a zone', { score: 50 }],
    ['a zone without a score', { zone: 'skip' }],
  ])('rejects a final pulse with %s', (_, invalid) => {
    const response = { sprints: [{ sprint, completedPoints: 5, finalPulse: invalid }] };
    expect(sprintHistoryResponseSchema.safeParse(response).success).toBe(false);
  });

  it('accepts a completed sprint with 5 completed points', () => {
    const response = { sprints: [{ sprint, completedPoints: 5, finalPulse }] };
    const result = sprintHistoryResponseSchema.safeParse(response);
    expect(result.success && result.data).toEqual(response);
  });

  it('accepts a sprint without completed points', () => {
    const response = { sprints: [{ sprint, completedPoints: null, finalPulse }] };
    expect(sprintHistoryResponseSchema.safeParse(response).success).toBe(true);
  });

  it('rejects negative completed points', () => {
    const response = { sprints: [{ sprint, completedPoints: -1, finalPulse }] };
    expect(sprintHistoryResponseSchema.safeParse(response).success).toBe(false);
  });

  it('rejects fractional completed points', () => {
    const response = { sprints: [{ sprint, completedPoints: 2.5, finalPulse }] };
    expect(sprintHistoryResponseSchema.safeParse(response).success).toBe(false);
  });

  it('accepts an empty list', () => {
    expect(sprintHistoryResponseSchema.safeParse({ sprints: [] }).success).toBe(true);
  });

  it('rejects an item without completed points', () => {
    const response = { sprints: [{ sprint, finalPulse }] };
    expect(sprintHistoryResponseSchema.safeParse(response).success).toBe(false);
  });

  it('rejects an item without the sprint', () => {
    const response = { sprints: [{ completedPoints: 5, finalPulse }] };
    expect(sprintHistoryResponseSchema.safeParse(response).success).toBe(false);
  });

  it('rejects a response without sprints', () => {
    expect(sprintHistoryResponseSchema.safeParse({}).success).toBe(false);
  });
});
