import { describe, expect, it } from 'vitest';
import {
  BURNDOWN_UNITS,
  sprintBurndownResponseSchema,
  startedSprintsResponseSchema,
} from '../index.js';

const sprint = {
  id: '3f6f1c2e-8a4b-4d5e-9c1a-2b3c4d5e6f70',
  number: 1,
  name: 'Спринт 1',
  status: 'active',
  goal: 'Запустить онбординг',
  committedPoints: 20,
  startDate: '2027-01-04',
  endDate: '2027-01-17',
};

const without = (object: object, field: string) =>
  Object.fromEntries(Object.entries(object).filter(([key]) => key !== field));

describe('startedSprintsResponseSchema', () => {
  it('accepts the active sprint followed by completed sprints', () => {
    const response = {
      sprints: [
        { ...sprint, number: 3, name: 'Спринт 3' },
        { ...sprint, number: 2, name: 'Спринт 2', status: 'completed' },
        { ...sprint, status: 'completed' },
      ],
    };
    expect(startedSprintsResponseSchema.safeParse(response).data).toEqual(response);
  });

  it.each([
    ['a response without sprints', {}],
    ['an invalid sprint in the list', { sprints: [sprint, without(sprint, 'name')] }],
  ])('rejects %s', (_, response) => {
    expect(startedSprintsResponseSchema.safeParse(response).success).toBe(false);
  });
});

// Two working weeks from Monday 2027-01-04; the report is read on 2027-01-11.
const week = {
  sprint,
  unit: 'points',
  committed: 20,
  unestimatedIssues: 0,
  start: { date: '2027-01-04', remaining: 20 },
  today: '2027-01-11',
  days: [
    { date: '2027-01-04', working: true, ideal: 18, remaining: 20 },
    { date: '2027-01-05', working: true, ideal: 16, remaining: 15 },
    { date: '2027-01-06', working: true, ideal: 14, remaining: 15 },
    { date: '2027-01-07', working: true, ideal: 12, remaining: 18 },
    { date: '2027-01-08', working: true, ideal: 10, remaining: 23 },
    { date: '2027-01-09', working: false, ideal: 10, remaining: 21 },
    { date: '2027-01-10', working: false, ideal: 10, remaining: 21 },
    { date: '2027-01-11', working: true, ideal: 8, remaining: 21 },
    { date: '2027-01-12', working: true, ideal: 6, remaining: null },
    { date: '2027-01-13', working: true, ideal: 4, remaining: null },
    { date: '2027-01-14', working: true, ideal: 2, remaining: null },
    { date: '2027-01-15', working: true, ideal: 0, remaining: null },
    { date: '2027-01-16', working: false, ideal: 0, remaining: null },
    { date: '2027-01-17', working: false, ideal: 0, remaining: null },
  ],
  scopeChanges: [
    {
      id: '7a1d9c3b-5e2f-4a6b-8c0d-1e2f3a4b5c6d',
      kind: 'added',
      issue: { key: 'TKT-5', title: 'Экран приглашения', deleted: false },
      pointsBefore: null,
      pointsAfter: 3,
      actor: null,
      occurredAt: '2027-01-07T09:00:00.000Z',
      date: '2027-01-07',
    },
  ],
};

describe('sprintBurndownResponseSchema', () => {
  it('accepts an active sprint with empty remaining after today', () => {
    expect(sprintBurndownResponseSchema.safeParse(week).data).toEqual(week);
  });

  it('accepts a completed sprint without today and with remaining empty after completion', () => {
    const response = {
      ...week,
      sprint: { ...sprint, status: 'completed' },
      today: null,
      days: [
        { date: '2027-01-14', working: true, ideal: 2, remaining: 13 },
        { date: '2027-01-15', working: true, ideal: 0, remaining: null },
        { date: '2027-01-16', working: false, ideal: 0, remaining: null },
        { date: '2027-01-17', working: false, ideal: 0, remaining: null },
      ],
    };
    expect(sprintBurndownResponseSchema.safeParse(response).data).toEqual(response);
  });

  it('accepts a fractional ideal value', () => {
    const response = {
      ...week,
      days: [{ date: '2027-01-04', working: true, ideal: 11.7, remaining: 13 }],
    };
    expect(sprintBurndownResponseSchema.safeParse(response).data).toEqual(response);
  });

  it.each([
    'sprint',
    'unit',
    'committed',
    'unestimatedIssues',
    'start',
    'today',
    'days',
    'scopeChanges',
  ])('rejects a response without %s', (field) => {
    expect(sprintBurndownResponseSchema.safeParse(without(week, field)).success).toBe(false);
  });

  it.each(['date', 'remaining'])('rejects a start without %s', (field) => {
    const response = { ...week, start: without(week.start, field) };
    expect(sprintBurndownResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each(['date', 'working', 'ideal', 'remaining'])('rejects a day without %s', (field) => {
    const response = { ...week, days: [without(week.days[0]!, field)] };
    expect(sprintBurndownResponseSchema.safeParse(response).success).toBe(false);
  });

  it('rejects a scope change without date', () => {
    const response = { ...week, scopeChanges: [without(week.scopeChanges[0]!, 'date')] };
    expect(sprintBurndownResponseSchema.safeParse(response).success).toBe(false);
  });

  it('rejects a working flag that is not a boolean', () => {
    const response = { ...week, days: [{ ...week.days[0], working: 'yes' }] };
    expect(sprintBurndownResponseSchema.safeParse(response).success).toBe(false);
  });

  it('rejects an empty list of days', () => {
    const response = { ...week, days: [] };
    expect(sprintBurndownResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each([
    ['day', { ...week, days: [{ ...week.days[0], date: '2027-02-30' }] }],
    ['start day', { ...week, start: { date: '04.01.2027', remaining: 20 } }],
    ['today', { ...week, today: '2027-01-11T10:00:00Z' }],
    ['scope change day', { ...week, scopeChanges: [{ ...week.scopeChanges[0], date: 'today' }] }],
  ])('rejects an invalid date of the %s', (_, response) => {
    expect(sprintBurndownResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each([
    ['remaining', { ...week, days: [{ ...week.days[0], remaining: -1 }] }],
    ['start remaining', { ...week, start: { date: '2027-01-04', remaining: -1 } }],
    ['ideal value', { ...week, days: [{ ...week.days[0], ideal: -0.5 }] }],
    ['commit', { ...week, committed: -1 }],
    ['number of unestimated issues', { ...week, unestimatedIssues: -1 }],
  ])('rejects a negative %s', (_, response) => {
    expect(sprintBurndownResponseSchema.safeParse(response).success).toBe(false);
  });

  it.each([
    ['remaining', { ...week, days: [{ ...week.days[0], remaining: 1.5 }] }],
    ['start remaining', { ...week, start: { date: '2027-01-04', remaining: 1.5 } }],
    ['commit', { ...week, committed: 1.5 }],
    ['number of unestimated issues', { ...week, unestimatedIssues: 1.5 }],
  ])('rejects a fractional %s', (_, response) => {
    expect(sprintBurndownResponseSchema.safeParse(response).success).toBe(false);
  });

  it('rejects an unknown unit', () => {
    const response = { ...week, unit: 'hours' };
    expect(sprintBurndownResponseSchema.safeParse(response).success).toBe(false);
  });

  it('accepts a burndown counted in issues', () => {
    expect(BURNDOWN_UNITS).toEqual(['points', 'issues']);
    const response = { ...week, unit: 'issues' };
    expect(sprintBurndownResponseSchema.safeParse(response).success).toBe(true);
  });
});
