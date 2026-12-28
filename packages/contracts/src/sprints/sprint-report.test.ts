import { describe, expect, it } from 'vitest';
import { sprintOverviewResponseSchema } from '../index.js';

const response = {
  sprint: {
    id: '0190a1b2-0000-7000-8000-000000000001',
    number: 1,
    name: 'Спринт 1',
    status: 'completed',
    goal: 'Запустить онбординг',
    committedPoints: 10,
    startDate: '2027-01-04',
    endDate: '2027-01-17',
  },
  completedPoints: 5,
  finalPulse: null,
  progress: null,
  velocity: 5,
  velocitySprints: 1,
  scopeChanges: [],
};

const first = {
  key: 'TKT-1',
  title: 'Первая',
  deleted: false,
  committed: true,
  outcome: 'done',
  firstPoints: 5,
  lastPoints: 5,
};
const points = {
  committed: 10,
  added: 3,
  estimateChange: 2,
  completed: 5,
  carriedOver: 8,
  removed: 2,
};
const report = {
  points,
  issues: [
    first,
    {
      ...first,
      key: 'TKT-2',
      title: 'Вторая',
      outcome: 'carried_over',
      firstPoints: 3,
    },
    {
      ...first,
      key: 'TKT-3',
      title: 'Третья',
      deleted: true,
      outcome: 'removed',
      firstPoints: 2,
      lastPoints: 2,
    },
    {
      ...first,
      key: 'TKT-4',
      title: 'Четвёртая',
      committed: false,
      outcome: 'carried_over',
      firstPoints: 3,
      lastPoints: 3,
    },
  ],
};

const parse = (value: unknown) => sprintOverviewResponseSchema.safeParse(value);
const withReport = (value: unknown) => ({ ...response, report: value });

describe('the report in sprintOverviewResponseSchema', () => {
  it('accepts the report of an ordinary sprint', () => {
    const completed = withReport(report);
    expect(parse(completed).data).toEqual(completed);
  });

  it.each(['planned', 'active'])('accepts a null report of a %s sprint', (status) => {
    const unfinished = {
      ...withReport(null),
      sprint: { ...response.sprint, status },
      completedPoints: null,
    };
    expect(parse(unfinished).data).toEqual(unfinished);
  });

  it('rejects a response without report', () => {
    expect(parse(response).success).toBe(false);
  });

  it.each(['points', 'issues'])('rejects a report without %s', (field) => {
    const partial: Record<string, unknown> = { ...report };
    delete partial[field];
    expect(parse(withReport(partial)).success).toBe(false);
  });

  it.each(['committed', 'added', 'estimateChange', 'completed', 'carriedOver', 'removed'])(
    'rejects points without %s',
    (field) => {
      const sums: Record<string, unknown> = { ...points };
      delete sums[field];
      expect(parse(withReport({ ...report, points: sums })).success).toBe(false);
    },
  );

  it('accepts a negative estimate change', () => {
    const completed = withReport({ ...report, points: { ...points, estimateChange: -3 } });
    expect(parse(completed).data).toEqual(completed);
  });

  it('accepts empty estimates of an issue', () => {
    const issues = [{ ...first, firstPoints: null, lastPoints: null }];
    const completed = withReport({ ...report, issues });
    expect(parse(completed).data).toEqual(completed);
  });

  it.each(['committed', 'added', 'completed', 'carriedOver', 'removed'])(
    'rejects a negative or fractional points.%s',
    (field) => {
      for (const value of [-1, 1.5]) {
        const invalid = withReport({ ...report, points: { ...points, [field]: value } });
        expect(parse(invalid).success).toBe(false);
      }
    },
  );

  it('rejects a fractional estimate change', () => {
    const invalid = withReport({ ...report, points: { ...points, estimateChange: 1.5 } });
    expect(parse(invalid).success).toBe(false);
  });

  it('rejects an unknown outcome', () => {
    const invalid = withReport({ ...report, issues: [{ ...first, outcome: 'moved' }] });
    expect(parse(invalid).success).toBe(false);
  });

  it.each(['firstPoints', 'lastPoints'])('rejects a %s outside the estimate scale', (field) => {
    const invalid = withReport({ ...report, issues: [{ ...first, [field]: 4 }] });
    expect(parse(invalid).success).toBe(false);
  });

  it.each(['key', 'title', 'deleted', 'committed', 'outcome', 'firstPoints', 'lastPoints'])(
    'rejects an issue of the report without %s',
    (field) => {
      const issue: Record<string, unknown> = { ...first };
      delete issue[field];
      expect(parse(withReport({ ...report, issues: [issue] })).success).toBe(false);
    },
  );
});
