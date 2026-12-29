import { describe, expect, it } from 'vitest';
import { velocityReportResponseSchema } from '../index.js';

const sprint = (number: number, committedPoints: number, completedPoints: number) => ({
  number,
  name: `Спринт ${number}`,
  committedPoints,
  completedPoints,
});

const sprints = (count: number) =>
  Array.from({ length: count }, (_, index) => sprint(index + 1, 20, 20));

const fourSprints = {
  sprints: [sprint(1, 20, 10), sprint(2, 20, 20), sprint(3, 22, 21), sprint(4, 18, 22)],
  average: 18.25,
};

describe('velocityReportResponseSchema', () => {
  it('accepts four completed sprints with a fractional average', () => {
    expect(velocityReportResponseSchema.safeParse(fourSprints).data).toEqual(fourSprints);
  });

  it('accepts an empty report without an average', () => {
    const empty = { sprints: [], average: null };
    expect(velocityReportResponseSchema.safeParse(empty).data).toEqual(empty);
  });

  it('accepts six sprints and rejects seven', () => {
    const six = { sprints: sprints(6), average: 20 };
    const seven = { sprints: sprints(7), average: 20 };
    expect(velocityReportResponseSchema.safeParse(six).success).toBe(true);
    expect(velocityReportResponseSchema.safeParse(seven).success).toBe(false);
  });

  it.each(['committedPoints', 'completedPoints'])(
    'rejects a negative or fractional %s',
    (field) => {
      for (const value of [-1, 1.5]) {
        const response = { sprints: [{ ...sprint(1, 20, 10), [field]: value }], average: 10 };
        expect(velocityReportResponseSchema.safeParse(response).success).toBe(false);
      }
    },
  );

  it.each([0, 1.5])('rejects the sprint number %s', (number) => {
    const response = { sprints: [{ ...sprint(1, 20, 10), number }], average: 10 };
    expect(velocityReportResponseSchema.safeParse(response).success).toBe(false);
  });

  it('rejects a negative average', () => {
    const response = { ...fourSprints, average: -1 };
    expect(velocityReportResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each(['sprints', 'average'])('rejects a report without %s', (field) => {
    const response: Record<string, unknown> = { ...fourSprints };
    delete response[field];
    expect(velocityReportResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each(['number', 'name', 'committedPoints', 'completedPoints'])(
    'rejects a sprint without %s',
    (field) => {
      const item: Record<string, unknown> = { ...sprint(1, 20, 10) };
      delete item[field];
      const response = { sprints: [item], average: 10 };
      expect(velocityReportResponseSchema.safeParse(response).success).toBe(false);
    },
  );
});
