import { describe, expect, it } from 'vitest';
import {
  completeSprintRequestSchema,
  createSprintRequestSchema,
  sprintDefaultsResponseSchema,
  sprintGoalSchema,
  sprintSchema,
  SPRINT_ERROR_CODES,
  startSprintRequestSchema,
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
    goal: null,
    committedPoints: null,
    startDate: '2027-01-04',
    endDate: '2027-01-17',
  };

  it('accepts a planned sprint', () => {
    expect(sprintSchema.safeParse(sprint).success).toBe(true);
  });

  it('accepts an active sprint with a goal and a commitment of 8', () => {
    const result = sprintSchema.safeParse({
      ...sprint,
      status: 'active',
      goal: 'Запустить онбординг',
      committedPoints: 8,
    });
    expect(result.success && [result.data.goal, result.data.committedPoints]).toEqual([
      'Запустить онбординг',
      8,
    ]);
  });

  it.each(['goal', 'committedPoints'])('rejects a sprint without %s', (key) => {
    const { [key]: _omitted, ...rest } = sprint as Record<string, unknown>;
    expect(sprintSchema.safeParse(rest).success).toBe(false);
  });

  it('rejects a negative commitment', () => {
    expect(sprintSchema.safeParse({ ...sprint, committedPoints: -1 }).success).toBe(false);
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

describe('startSprintRequestSchema', () => {
  const start = { goal: 'Запустить онбординг', startDate: '2027-01-04', endDate: '2027-01-17' };

  it('accepts a goal with two dates', () => {
    expect(startSprintRequestSchema.safeParse(start).success).toBe(true);
  });

  it('trims spaces around the goal', () => {
    const result = startSprintRequestSchema.safeParse({
      ...start,
      goal: '  Запустить онбординг  ',
    });
    expect(result.success && result.data.goal).toBe('Запустить онбординг');
  });

  it('rejects a goal of three spaces', () => {
    expect(startSprintRequestSchema.safeParse({ ...start, goal: '   ' }).success).toBe(false);
  });

  it('accepts a goal of 500 characters and rejects 501', () => {
    expect(startSprintRequestSchema.safeParse({ ...start, goal: 'a'.repeat(500) }).success).toBe(
      true,
    );
    expect(startSprintRequestSchema.safeParse({ ...start, goal: 'a'.repeat(501) }).success).toBe(
      false,
    );
  });

  it('rejects a body without a goal', () => {
    const { goal: _goal, ...rest } = start;
    expect(startSprintRequestSchema.safeParse(rest).success).toBe(false);
  });

  it('rejects an extra field', () => {
    expect(startSprintRequestSchema.safeParse({ ...start, status: 'active' }).success).toBe(false);
  });

  it('rejects an end date before the start date', () => {
    const result = startSprintRequestSchema.safeParse({ ...start, endDate: '2027-01-03' });
    expect(result.success).toBe(false);
    expect(!result.success && result.error.issues[0]?.path).toEqual(['endDate']);
  });

  it('rejects a date after 2999-12-31', () => {
    expect(startSprintRequestSchema.safeParse({ ...start, endDate: '3000-01-01' }).success).toBe(
      false,
    );
    expect(
      startSprintRequestSchema.safeParse({
        ...start,
        startDate: '3000-01-01',
        endDate: '3000-01-02',
      }).success,
    ).toBe(false);
  });

  it('accepts dates in the past', () => {
    const result = startSprintRequestSchema.safeParse({
      ...start,
      startDate: '2020-01-06',
      endDate: '2020-01-19',
    });
    expect(result.success).toBe(true);
  });
});

describe('sprintGoalSchema', () => {
  it('trims and keeps a goal', () => {
    expect(sprintGoalSchema.parse(' Цель ')).toBe('Цель');
  });
});

describe('SPRINT_ERROR_CODES', () => {
  it.each([
    'SPRINT_NOT_FOUND',
    'SPRINT_NOT_PLANNED',
    'ACTIVE_SPRINT_EXISTS',
    'SPRINT_HAS_NO_ISSUES',
    'SPRINT_NOT_ACTIVE',
    'SPRINT_NOT_STARTED',
    'SPRINT_TOO_LONG',
    'SPRINT_NOT_COMPLETED',
  ])('contains %s', (code) => {
    expect(SPRINT_ERROR_CODES).toContain(code);
  });
});

describe('completeSprintRequestSchema', () => {
  it('accepts moving open issues to the backlog', () => {
    const body = { openIssuesTo: 'backlog' };
    expect(completeSprintRequestSchema.safeParse(body).data).toEqual(body);
  });

  it('accepts moving open issues to the next sprint with a name for a new one', () => {
    const body = { openIssuesTo: 'next_sprint', newSprintName: 'Спринт 2' };
    expect(completeSprintRequestSchema.safeParse(body).data).toEqual(body);
  });

  it('trims spaces around the new sprint name', () => {
    const body = { openIssuesTo: 'next_sprint', newSprintName: '  Спринт 2  ' };
    expect(completeSprintRequestSchema.safeParse(body).data).toEqual({
      openIssuesTo: 'next_sprint',
      newSprintName: 'Спринт 2',
    });
  });

  it('rejects a new sprint name of three spaces', () => {
    const body = { openIssuesTo: 'next_sprint', newSprintName: '   ' };
    expect(completeSprintRequestSchema.safeParse(body).success).toBe(false);
  });

  it('rejects a new sprint name of 65 characters', () => {
    const body = { openIssuesTo: 'next_sprint', newSprintName: 'a'.repeat(65) };
    expect(completeSprintRequestSchema.safeParse(body).success).toBe(false);
  });

  it.each([
    ['an empty body', {}],
    ['an unknown place', { openIssuesTo: 'trash' }],
    ['the next sprint without a name', { openIssuesTo: 'next_sprint' }],
    ['an extra field', { openIssuesTo: 'backlog', newSprintName: 'Спринт 2' }],
  ])('rejects %s', (_case, body) => {
    expect(completeSprintRequestSchema.safeParse(body).success).toBe(false);
  });
});
