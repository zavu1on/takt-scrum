import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { WorkingDays } from '../../../shared/domain/working-days.js';
import { aPulseIssue, scopeLog } from '../testing/pulse.factory.js';
import { PulseConfig } from './pulse-config.js';
import { PulseIssueStatuses } from './pulse-issue.js';
import { SprintDays } from './sprint-days.js';
import { SprintPulse, type SprintPulseInput } from './sprint-pulse.js';

const calendar = new WorkingCalendar('UTC', WorkingDays.default());
const day = (text: string) => CalendarDate.parse(text);

const report = (userId: string, date: string, level: number) => ({
  userId,
  date: day(date),
  level,
});

const done = (storyPoints: number) => aPulseIssue({ storyPoints, status: PulseIssueStatuses.Done });
const open = (storyPoints: number) => aPulseIssue({ storyPoints });

/**
 * A sprint of 20 points where `left` points are not done. They are split between one issue in
 * progress per name in `assignees`, or stay in `todo`. The first `blocked` of those are blocked.
 */
function work(left: number, assignees: string[] = [], blocked = 0) {
  const inProgress = assignees.map((assigneeId, index) =>
    aPulseIssue({
      storyPoints: index === 0 ? left - (assignees.length - 1) : 1,
      status: PulseIssueStatuses.InProgress,
      assigneeId,
      blocked: index < blocked,
    }),
  );
  return [done(20 - left), ...(assignees.length === 0 ? [open(left)] : inProgress)];
}

/** Sprint 4–17 January 2027 on Monday 11 January, half done, with no changes and no check-ins. */
function measure(overrides: Partial<SprintPulseInput> = {}): SprintPulse {
  const today = overrides.today ?? day('2027-01-11');
  return SprintPulse.measure(
    {
      days: SprintDays.of({
        period: { start: day('2027-01-04'), end: day('2027-01-17') },
        calendar,
        today,
      }),
      issues: [done(5), done(5), open(5), open(5)],
      quietDays: 2,
      log: [],
      committedPoints: 20,
      committedIssueCount: 4,
      reports: [],
      participantIds: ['anna'],
      calendar,
      today,
      ...overrides,
    },
    PulseConfig.default(),
  );
}

const weightsOf = (pulse: SprintPulse) => pulse.breakdown.map(({ weight }) => weight);

/** A sprint on plan with a commitment of 80 points to which an issue has been added. */
const withAdded = (points: number) =>
  measure({ log: [scopeLog.added('new', points)], committedPoints: 80 });

describe('Sprint pulse', () => {
  it('is 100 and steady for a sprint on plan with nothing stuck', () => {
    const pulse = measure();

    expect(pulse.score).toBe(100);
    expect(pulse.zone).toBe('steady');
  });

  it('leaves out a component without data together with its weight', () => {
    // No check-ins, so the confidence has no data.
    const pulse = measure();
    const confidence = pulse.components.find((component) => component.kind === 'confidence');

    expect(confidence?.value).toBeNull();
    expect(pulse.score).toBe(100);
  });

  it('rounds the score of a sprint behind the plan to 79', () => {
    const pulse = measure({ issues: [done(5), done(2), open(13)] });

    expect(pulse.components[0]?.value).toBeCloseTo(0.5);
    expect(pulse.score).toBe(79);
    expect(pulse.zone).toBe('skip');
  });

  it.each([
    [100, 'steady', { issues: work(10) }],
    [80, 'steady', { issues: work(6, Array<string>(6).fill('boris'), 1) }],
    [79, 'skip', { issues: work(13) }],
    [50, 'skip', { issues: work(13, ['boris', 'boris', 'boris', 'vera'], 2) }],
    [49, 'arrhythmia', { issues: work(13, Array<string>(5).fill('boris'), 2) }],
    [
      0,
      'arrhythmia',
      { issues: work(20, ['boris', 'boris', 'boris'], 3), log: [scopeLog.added('new', 5)] },
    ],
  ])('gives the score %i the zone %s', (score, zone, input) => {
    const pulse = measure(input);

    expect(pulse.score).toBe(score);
    expect(pulse.zone).toBe(zone);
  });

  it('rounds 79.5 up to 80', () => {
    // Every component is 1, except the load, which is 0, and the confidence, which is 0.3.
    const pulse = measure({
      issues: work(3, ['boris', 'boris', 'boris']),
      reports: [{ userId: 'anna', date: day('2027-01-11'), level: 1 }],
    });

    expect(pulse.score).toBe(80);
    expect(pulse.zone).toBe('steady');
  });

  it('rounds a half up when floating point math leaves it just below the half', () => {
    // The exact score is 49.5, and the sum of the weighted values gives 49.49999999999999.
    const pulse = measure({
      issues: work(2, ['boris', 'vera'], 1),
      log: [scopeLog.added('new', 5)],
      reports: [{ userId: 'anna', date: day('2027-01-11'), level: 1 }],
    });

    expect(pulse.score).toBe(50);
    expect(pulse.zone).toBe('skip');
  });

  it('is 35 when nothing is done and the only work in progress is blocked', () => {
    const pulse = measure({ issues: work(20, ['anna'], 1) });

    expect(pulse.components[0]?.value).toBe(0);
    expect(pulse.components[2]?.value).toBe(0);
    expect(pulse.score).toBe(35);
  });

  it('is 60 when every issue has been removed from the sprint', () => {
    const pulse = measure({
      issues: [],
      log: [scopeLog.removed('a', 5), scopeLog.removed('b', 5)],
      committedPoints: 10,
      committedIssueCount: 2,
    });

    expect(pulse.components[0]?.value).toBeNull();
    expect(pulse.components[1]?.value).toBe(0);
    expect(pulse.score).toBe(60);
  });

  it('leaves out the pace of a sprint that has only days off', () => {
    const pulse = measure({
      days: SprintDays.of({
        period: { start: day('2027-01-09'), end: day('2027-01-10') },
        calendar,
        today: day('2027-01-11'),
      }),
      issues: [open(20)],
    });

    expect(pulse.components[0]?.value).toBeNull();
    expect(pulse.score).toBe(100);
  });

  it.each([
    ['second', '2027-01-05', 91],
    ['third', '2027-01-06', 73],
  ])('lets the pace weigh less at the start: the %s day, %s, gives %i', (_name, today, score) => {
    const pulse = measure({ today: day(today), issues: [open(20)] });

    expect(pulse.score).toBe(score);
  });

  it('is 93 with the check-ins of the last 2 working days', () => {
    const pulse = measure({
      participantIds: ['anna', 'boris', 'vera'],
      reports: [
        report('boris', '2027-01-07', 1),
        report('boris', '2027-01-08', 4),
        report('boris', '2027-01-11', 2),
        report('anna', '2027-01-11', 3),
      ],
    });

    expect(pulse.components[4]?.value).toBeCloseTo(0.55);
    expect(pulse.score).toBe(93);
  });

  describe('breakdown', () => {
    it('lists the five components with their values and weights when all have data', () => {
      const pulse = measure({ reports: [report('boris', '2027-01-11', 5)] });

      expect(pulse.breakdown.map(({ kind }) => kind)).toEqual([
        'pace',
        'scope',
        'flow',
        'wip',
        'confidence',
      ]);
      expect(weightsOf(pulse)).toEqual([0.35, 0.2, 0.2, 0.1, 0.15]);
      expect(pulse.breakdown[0]?.value).toBe(1);
    });

    it('gives a component without data no value and no weight, and the others share its weight', () => {
      // 13 of 20 points are left and nobody has checked in.
      const { breakdown } = measure({ issues: [done(5), done(2), open(13)] });

      expect(breakdown[0]?.value).toBeCloseTo(0.5);
      expect(breakdown[0]?.weight).toBeCloseTo(0.35 / 0.85);
      expect(breakdown[4]).toEqual({ kind: 'confidence', value: null, weight: null });
    });

    it('gives the pace half its weight at the start, and the weights still add up to 1', () => {
      const pulse = measure({ today: day('2027-01-05') });

      expect(pulse.breakdown[0]?.weight).toBeCloseTo(0.175 / 0.675);
      expect(weightsOf(pulse).reduce<number>((sum, weight) => sum + (weight ?? 0), 0)).toBeCloseTo(
        1,
      );
    });
  });

  describe('reasons', () => {
    it('keeps a lag of 5% out on 5 January and names it on 6 January', () => {
      const secondDay = measure({ today: day('2027-01-05'), issues: [done(1), open(19)] });
      const thirdDay = measure({ today: day('2027-01-06'), issues: [done(3), open(17)] });

      // The loss is 0.029 with half of the weight and 0.058 with the full weight.
      expect(secondDay.components[0]?.weight).toBeCloseTo(0.175);
      expect(secondDay.reasons).toEqual([]);
      expect(thirdDay.reasons).toMatchObject([{ kind: 'pace', size: 1 }]);
    });

    it('gives no reasons when the only component below 1 has no data', () => {
      const pulse = measure();

      expect(pulse.components[4]?.value).toBeNull();
      expect(pulse.reasons).toEqual([]);
    });

    it('takes a loss of exactly 0.03 as too small and a loss of 0.05 as a reason', () => {
      expect(withAdded(3).components[1]?.loss).toBe(0.03);
      expect(withAdded(3).reasons).toEqual([]);
      expect(withAdded(5).components[1]?.loss).toBe(0.05);
      expect(withAdded(5).reasons).toMatchObject([{ kind: 'scope' }]);
    });

    it('keeps the three largest losses of four', () => {
      // 723 of 1000 points are stuck, the scope has grown by a half and 4 of 9 report a 1.
      const members = Array.from({ length: 9 }, (_, index) => `user-${index}`);
      const pulse = measure({
        issues: [
          done(277),
          aPulseIssue({
            storyPoints: 723,
            status: PulseIssueStatuses.InProgress,
            assigneeId: 'boris',
            blocked: true,
          }),
        ],
        committedPoints: 1000,
        log: [scopeLog.added('new', 500)],
        participantIds: members,
        reports: members.slice(0, 4).map((userId) => report(userId, '2027-01-11', 1)),
      });

      const losses = pulse.components.map(({ loss }) => loss);
      expect(losses).toEqual([expect.closeTo(0.26), 0.2, 0.2, 0, expect.closeTo(0.13)]);
      // The scope and the blockers lose the same, so the scope stays first.
      expect(pulse.reasons.map(({ kind }) => kind)).toEqual(['pace', 'scope', 'flow']);
    });

    it('puts the blockers before the pace when they take more from the score', () => {
      // The pace is 0.5 and loses 0.175, the blockers are 0 and lose 0.2.
      const pulse = measure({ issues: work(13, ['boris'], 1) });

      expect(pulse.components[0]?.value).toBeCloseTo(0.5);
      expect(pulse.components[2]?.value).toBe(0);
      expect(pulse.reasons.map(({ kind }) => kind)).toEqual(['flow', 'pace']);
    });

    it('puts the larger loss first', () => {
      // The pace loses 0.175 and the scope loses 0.2.
      const pulse = measure({
        issues: [done(5), done(2), open(13)],
        log: [scopeLog.added('new', 5)],
      });

      expect(pulse.reasons.map(({ kind }) => kind)).toEqual(['scope', 'pace']);
    });
  });
});
