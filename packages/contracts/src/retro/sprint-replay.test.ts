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

const withStalled = (patch: object) => ({ stalled: { ...replay.stalled, ...patch } });
const withBlocked = (patch: object) => ({ blocked: { ...replay.blocked, ...patch } });

describe('sprintReplayResponseSchema constraints', () => {
  const inStalled = (patch: object) => withStalled({ issues: [{ ...stalledIssue, ...patch }] });
  const inBlocked = (patch: object) => withBlocked({ issues: [{ ...blockedIssue, ...patch }] });

  it.each([
    ['no completedOn', { completedOn: undefined }],
    ['a completion day that is not a date', { completedOn: '2027-01-15T15:00:00Z' }],
    ['no cardiogram', { cardiogram: undefined }],
    ['a cardiogram with no days field', { cardiogram: {} }],
    ['a cardiogram without days', { cardiogram: { days: [] } }],
    ['no confidenceTrend', { confidenceTrend: undefined }],
    ['no stalled list', { stalled: undefined }],
    ['no blocked list', { blocked: undefined }],
    ['no quietDays', withStalled({ quietDays: undefined })],
    ['a limit of 0 quiet days', withStalled({ quietDays: 0 })],
    ['a fractional quietDays', withStalled({ quietDays: 1.5 })],
    ['no total of stalled issues', withStalled({ total: undefined })],
    ['a negative total of stalled issues', withStalled({ total: -1 })],
    ['a fractional total of stalled issues', withStalled({ total: 1.5 })],
    ['no total of blocked issues', withBlocked({ total: undefined })],
    ['a negative total of blocked issues', withBlocked({ total: -1 })],
    ['a fractional total of blocked issues', withBlocked({ total: 1.5 })],
    ['no stalled issues field', withStalled({ issues: undefined })],
    ['no blocked issues field', withBlocked({ issues: undefined })],
    ['a stalled issue without key', inStalled({ key: undefined })],
    ['a blocked issue without key', inBlocked({ key: undefined })],
    ['a stalled issue without title', inStalled({ title: undefined })],
    ['a blocked issue without title', inBlocked({ title: undefined })],
    ['a stalled issue without deleted', inStalled({ deleted: undefined })],
    ['a blocked issue without deleted', inBlocked({ deleted: undefined })],
    ['a stalled issue without aging', inStalled({ aging: undefined })],
    ['0 stalled days', inStalled({ aging: { days: 0, level: 'low' } })],
    ['a blocked issue without days', inBlocked({ days: undefined })],
    ['0 blocked days', inBlocked({ days: 0 })],
    ['fractional blocked days', inBlocked({ days: 1.5 })],
  ])('rejects %s', (_, value) => {
    expect(parse(value).success).toBe(false);
  });
});
