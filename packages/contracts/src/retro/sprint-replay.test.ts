import { describe, expect, it } from 'vitest';
import { SPRINT_REPLAY_ISSUES_MAX, sprintReplayResponseSchema } from '../index.js';

const stalledIssue = {
  key: 'TKT-1',
  title: 'Починить сборку',
  deleted: false,
  aging: { days: 5, level: 'medium' },
};

const blockedIssue = { key: 'TKT-2', title: 'Выгрузка отчёта', deleted: true, days: 2 };

const replay = {
  completedOn: '2027-01-15',
  cardiogram: {
    days: [
      { date: '2027-01-04', score: 82, zone: 'steady' },
      { date: '2027-01-05', score: null, zone: null },
    ],
  },
  confidenceTrend: [
    { date: '2027-01-04', averageConfidence: 3.5 },
    { date: '2027-01-05', averageConfidence: null },
  ],
  stalled: { quietDays: 3, total: 1, issues: [stalledIssue] },
  blocked: { total: 1, issues: [blockedIssue] },
};

describe('sprintReplayResponseSchema', () => {
  it('accepts a full replay', () => {
    const result = sprintReplayResponseSchema.safeParse(replay);
    expect(result.success && result.data).toEqual(replay);
  });
});

const parse = (value: object) => sprintReplayResponseSchema.safeParse({ ...replay, ...value });

describe('sprintReplayResponseSchema without data', () => {
  it('accepts an empty cardiogram, an empty trend and empty lists', () => {
    const empty = {
      completedOn: '2027-01-15',
      cardiogram: null,
      confidenceTrend: [],
      stalled: { quietDays: 3, total: 0, issues: [] },
      blocked: { total: 0, issues: [] },
    };
    const result = sprintReplayResponseSchema.safeParse(empty);
    expect(result.success && result.data).toEqual(empty);
  });
});

describe('sprintReplayResponseSchema list limit', () => {
  const stalled = (length: number) => ({
    stalled: { quietDays: 3, total: 6, issues: Array(length).fill(stalledIssue) },
  });
  const blocked = (length: number) => ({
    blocked: { total: 6, issues: Array(length).fill(blockedIssue) },
  });

  it('limits a list to 5 issues', () => {
    expect(SPRINT_REPLAY_ISSUES_MAX).toBe(5);
  });

  it.each([
    ['stalled', stalled],
    ['blocked', blocked],
  ])('accepts 5 and rejects 6 issues in the %s list', (_, list) => {
    expect(parse(list(5)).success).toBe(true);
    expect(parse(list(6)).success).toBe(false);
  });
});

describe('sprintReplayResponseSchema constraints', () => {
  const stalled = { quietDays: 3, total: 1, issues: [stalledIssue] };

  it.each([
    ['0 blocked days', { blocked: { total: 1, issues: [{ ...blockedIssue, days: 0 }] } }],
    [
      '0 stalled days',
      { stalled: { ...stalled, issues: [{ ...stalledIssue, aging: { days: 0, level: 'low' } }] } },
    ],
    ['a cardiogram without days', { cardiogram: { days: [] } }],
    ['no quietDays', { stalled: { ...stalled, quietDays: undefined } }],
    ['a limit of 0 quiet days', { stalled: { ...stalled, quietDays: 0 } }],
    ['a negative total of stalled issues', { stalled: { ...stalled, total: -1 } }],
    ['a negative total of blocked issues', { blocked: { total: -1, issues: [] } }],
    ['a completion day that is not a date', { completedOn: '2027-01-15T15:00:00Z' }],
    ['no cardiogram', { cardiogram: undefined }],
  ])('rejects %s', (_, value) => {
    expect(parse(value).success).toBe(false);
  });
});
