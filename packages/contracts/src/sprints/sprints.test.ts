import { describe, expect, it } from 'vitest';
import {
  createSprintRequestSchema,
  sprintDefaultsResponseSchema,
  sprintSchema,
} from './sprints.js';

const valid = { name: 'Спринт 1', startDate: '2027-01-04', endDate: '2027-01-17' };

describe('createSprintRequestSchema', () => {
  it('accepts a two-week sprint', () => {
    expect(createSprintRequestSchema.safeParse(valid).success).toBe(true);
  });

  it('accepts a one-day sprint', () => {
    const result = createSprintRequestSchema.safeParse({ ...valid, endDate: '2027-01-04' });
    expect(result.success).toBe(true);
  });

  it('trims spaces around the name', () => {
    const result = createSprintRequestSchema.safeParse({ ...valid, name: '  Спринт 1  ' });
    expect(result.success && result.data.name).toBe('Спринт 1');
  });

  it('rejects a name of spaces', () => {
    expect(createSprintRequestSchema.safeParse({ ...valid, name: '   ' }).success).toBe(false);
  });

  it('accepts a name of 64 characters and rejects 65', () => {
    expect(createSprintRequestSchema.safeParse({ ...valid, name: 'a'.repeat(64) }).success).toBe(
      true,
    );
    expect(createSprintRequestSchema.safeParse({ ...valid, name: 'a'.repeat(65) }).success).toBe(
      false,
    );
  });

  it.each(['2027-02-30', '04.01.2027'])('rejects the date %s', (date) => {
    expect(createSprintRequestSchema.safeParse({ ...valid, startDate: date }).success).toBe(false);
    expect(createSprintRequestSchema.safeParse({ ...valid, endDate: date }).success).toBe(false);
  });

  it('rejects an end before the start with the error on endDate', () => {
    const result = createSprintRequestSchema.safeParse({
      ...valid,
      startDate: '2027-01-17',
      endDate: '2027-01-04',
    });
    expect(result.success).toBe(false);
    expect(!result.success && result.error.issues[0]?.path).toEqual(['endDate']);
  });

  it('accepts the maximum date 2999-12-31', () => {
    const result = createSprintRequestSchema.safeParse({
      ...valid,
      startDate: '2999-12-31',
      endDate: '2999-12-31',
    });
    expect(result.success).toBe(true);
  });

  it.each(['startDate', 'endDate'])('rejects %s after 2999-12-31 with the error on it', (field) => {
    const result = createSprintRequestSchema.safeParse({
      ...valid,
      startDate: '2027-01-04',
      endDate: '2999-12-31',
      [field]: '3000-01-01',
    });
    expect(result.success).toBe(false);
    expect(!result.success && result.error.issues.map((issue) => issue.path)).toContainEqual([
      field,
    ]);
  });

  it('rejects a missing field', () => {
    const { endDate: _endDate, ...rest } = valid;
    expect(createSprintRequestSchema.safeParse(rest).success).toBe(false);
  });

  it('rejects an extra field', () => {
    expect(createSprintRequestSchema.safeParse({ ...valid, status: 'active' }).success).toBe(false);
  });
});

describe('sprintSchema', () => {
  const sprint = {
    id: '0b0e4f5e-6f0e-4a55-9d0e-3c6d3f1b2a10',
    number: 1,
    name: 'Спринт 1',
    status: 'planned',
    startDate: '2027-01-04',
    endDate: '2027-01-17',
  };

  it('accepts a planned sprint', () => {
    expect(sprintSchema.safeParse(sprint).success).toBe(true);
  });

  it('rejects the status draft', () => {
    expect(sprintSchema.safeParse({ ...sprint, status: 'draft' }).success).toBe(false);
  });

  it('rejects number 0', () => {
    expect(sprintSchema.safeParse({ ...sprint, number: 0 }).success).toBe(false);
  });
});

describe('sprintDefaultsResponseSchema', () => {
  it('accepts the defaults of a project without sprints', () => {
    const body = { number: 1, startDate: '2027-01-04', endDate: '2027-01-17' };
    expect(sprintDefaultsResponseSchema.safeParse(body).success).toBe(true);
  });

  it('accepts a start of 3000-01-01 computed after the maximum sprint date', () => {
    const body = { number: 2, startDate: '3000-01-01', endDate: '3000-01-14' };
    expect(sprintDefaultsResponseSchema.safeParse(body).success).toBe(true);
  });

  it('rejects a response without the number', () => {
    const body = { startDate: '2027-01-04', endDate: '2027-01-17' };
    expect(sprintDefaultsResponseSchema.safeParse(body).success).toBe(false);
  });
});
