import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { WorkingDays } from '../../../shared/domain/working-days.js';
import { BurndownPeriod } from './burndown-period.js';
import { SprintPeriod } from './sprint-period.js';
import { SprintTooLongForBurndownError } from './sprints.errors.js';

interface APeriodOptions {
  start?: string;
  end?: string;
  /** Moments are given in the time of the organization, Europe/Moscow. */
  startedAt?: string;
  completedAt?: string | null;
  now?: string;
  workingDays?: number[];
}

const moscow = (time: string): Date => new Date(`${time}+03:00`);

/** The burndown period of «Спринт 1»: 4 to 17 January 2027, started on its first day. */
function aPeriod(options: APeriodOptions = {}): BurndownPeriod {
  return BurndownPeriod.of({
    period: new SprintPeriod(
      CalendarDate.parse(options.start ?? '2027-01-04'),
      CalendarDate.parse(options.end ?? '2027-01-17'),
    ),
    calendar: new WorkingCalendar(
      'Europe/Moscow',
      WorkingDays.fromDays(options.workingDays ?? [1, 2, 3, 4, 5]),
    ),
    startedAt: moscow(options.startedAt ?? '2027-01-04T10:00'),
    completedAt: options.completedAt ? moscow(options.completedAt) : null,
    now: moscow(options.now ?? '2027-01-04T12:00'),
  });
}

const idealByDate = (period: BurndownPeriod, committed = 20) =>
  Object.fromEntries(period.idealLine(committed).map((d) => [d.date.toString(), d.ideal]));

describe('BurndownPeriod', () => {
  it('leads the ideal line to zero in equal steps per working day of two weeks', () => {
    const line = aPeriod().idealLine(20);

    expect(line.map((day) => day.date.toString())).toEqual([
      '2027-01-04',
      '2027-01-05',
      '2027-01-06',
      '2027-01-07',
      '2027-01-08',
      '2027-01-09',
      '2027-01-10',
      '2027-01-11',
      '2027-01-12',
      '2027-01-13',
      '2027-01-14',
      '2027-01-15',
      '2027-01-16',
      '2027-01-17',
    ]);
    expect(line.map((day) => day.ideal)).toEqual([18, 16, 14, 12, 10, 10, 10, 8, 6, 4, 2, 0, 0, 0]);
    expect(line.map((day) => day.working)).toEqual([
      true,
      true,
      true,
      true,
      true,
      false,
      false,
      true,
      true,
      true,
      true,
      true,
      false,
      false,
    ]);
  });

  it('keeps the ideal line on the commitment until the last day when no day of the sprint is a working one', () => {
    const period = aPeriod({
      start: '2027-01-09',
      end: '2027-01-10',
      startedAt: '2027-01-09T10:00',
      now: '2027-01-09T12:00',
    });

    expect(idealByDate(period)).toEqual({ '2027-01-09': 20, '2027-01-10': 0 });
  });

  it('keeps the current working days of the organization for past days', () => {
    const period = aPeriod({ workingDays: [1, 2, 3, 4], now: '2027-01-11T12:00' });
    const line = period.idealLine(20);

    expect(line[0]?.ideal).toBe(17.5);
    expect(line.slice(3, 7).map((day) => day.ideal)).toEqual([10, 10, 10, 10]);
    expect(line[4]?.working).toBe(false);
  });

  it('adds days up to today when the active sprint is overdue', () => {
    const period = aPeriod({ now: '2027-01-19T12:00' });
    const line = period.idealLine(20);

    expect(line.at(-1)?.date.toString()).toBe('2027-01-19');
    expect(line.slice(-2).map((day) => day.ideal)).toEqual([0, 0]);
  });

  it('begins at the start day when the sprint started before its start date', () => {
    const period = aPeriod({ startedAt: '2027-01-01T10:00' });
    const ideal = idealByDate(period);

    expect(Object.keys(ideal)[0]).toBe('2027-01-01');
    expect([ideal['2027-01-01'], ideal['2027-01-02'], ideal['2027-01-03']]).toEqual([20, 20, 20]);
    expect(ideal['2027-01-04']).toBe(18);
  });

  it('begins at the start date when the sprint started after it', () => {
    const period = aPeriod({ startedAt: '2027-01-06T10:00', now: '2027-01-06T12:00' });

    expect(period.idealLine(20)[0]?.date.toString()).toBe('2027-01-04');
    expect(period.startDay.toString()).toBe('2027-01-06');
  });

  it('takes the start day and today in the time zone of the organization', () => {
    // 00:30 in Moscow is still the previous day in UTC.
    const period = aPeriod({ startedAt: '2027-01-04T00:30', now: '2027-01-06T00:30' });

    expect(period.startDay.toString()).toBe('2027-01-04');
    expect(period.today?.toString()).toBe('2027-01-06');
    expect(period.lastRemainingDay.toString()).toBe('2027-01-06');
  });

  it('runs to the end date when the sprint was completed before it', () => {
    const period = aPeriod({ completedAt: '2027-01-14T18:00', now: '2027-01-20T12:00' });

    expect(period.idealLine(20).at(-1)?.date.toString()).toBe('2027-01-17');
    expect(period.lastRemainingDay.toString()).toBe('2027-01-14');
    expect(period.today).toBeNull();
  });

  it('runs to the completion day when the sprint was completed after its end date', () => {
    const period = aPeriod({ completedAt: '2027-01-19T18:00', now: '2027-01-25T12:00' });

    expect(period.idealLine(20).at(-1)?.date.toString()).toBe('2027-01-19');
    expect(period.lastRemainingDay.toString()).toBe('2027-01-19');
    expect(period.today).toBeNull();
  });

  it('covers 366 days', () => {
    const period = aPeriod({
      start: '2027-01-01',
      end: '2028-01-01',
      startedAt: '2027-01-01T10:00',
    });

    expect(period.idealLine(20)).toHaveLength(366);
  });

  it('does not cover 367 days', () => {
    expect(() =>
      aPeriod({ start: '2027-01-01', end: '2028-01-02', startedAt: '2027-01-01T10:00' }),
    ).toThrow(SprintTooLongForBurndownError);
  });

  it('does not cover a sprint that is overdue for more than 366 days', () => {
    expect(() => aPeriod({ now: '2028-01-05T12:00' })).toThrow(SprintTooLongForBurndownError);
  });
});
