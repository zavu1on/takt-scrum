import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { WorkingDays } from '../../../shared/domain/working-days.js';
import { ConfidenceTrend } from './confidence-trend.js';
import { Confidence } from './confidence.js';

// 2027-01-07 is a Thursday, 2027-01-09 is a Saturday and 2027-01-11 is a Monday.
const MONDAY_TO_FRIDAY = new WorkingCalendar('Europe/Moscow', WorkingDays.default());

const report = (date: string, level: number) => ({
  date: CalendarDate.parse(date),
  confidence: Confidence.of(level),
});

/** The trend as pairs of the day and its average, easy to compare. */
const trendOf = (reports: ReturnType<typeof report>[], today: string) =>
  ConfidenceTrend.of({
    reports,
    calendar: MONDAY_TO_FRIDAY,
    today: CalendarDate.parse(today),
  }).map((day) => [day.date.toString(), day.averageConfidence]);

describe('Confidence trend', () => {
  it('is empty while the sprint has no check-ins', () => {
    expect(trendOf([], '2027-01-11')).toEqual([]);
  });

  it('averages each day and leaves a working day without check-ins empty', () => {
    const reports = [report('2027-01-05', 5), report('2027-01-05', 4), report('2027-01-07', 3)];

    expect(trendOf(reports, '2027-01-07')).toEqual([
      ['2027-01-05', 4.5],
      ['2027-01-06', null],
      ['2027-01-07', 3],
    ]);
  });

  it('leaves out the weekend without check-ins', () => {
    const reports = [report('2027-01-07', 5), report('2027-01-07', 4), report('2027-01-11', 3)];

    expect(trendOf(reports, '2027-01-11')).toEqual([
      ['2027-01-07', 4.5],
      ['2027-01-08', null],
      ['2027-01-11', 3],
    ]);
  });

  it('keeps a day with check-ins that is no longer a working day', () => {
    const reports = [report('2027-01-09', 2)];

    expect(trendOf(reports, '2027-01-11')).toEqual([
      ['2027-01-09', 2],
      ['2027-01-11', null],
    ]);
  });

  it('starts from the earliest check-in, in whatever order the reports come', () => {
    const reports = [report('2027-01-11', 3), report('2027-01-08', 4)];

    expect(trendOf(reports, '2027-01-11')).toEqual([
      ['2027-01-08', 4],
      ['2027-01-11', 3],
    ]);
  });

  it('ends before today when today is not a working day and has no check-ins', () => {
    expect(trendOf([report('2027-01-08', 4)], '2027-01-10')).toEqual([['2027-01-08', 4]]);
  });
});

const completedTrendOf = (reports: ReturnType<typeof report>[], completedOn: string) =>
  ConfidenceTrend.ofCompleted({
    reports,
    calendar: MONDAY_TO_FRIDAY,
    completedOn: CalendarDate.parse(completedOn),
  }).map((day) => [day.date.toString(), day.averageConfidence]);

describe('Confidence trend of a completed sprint', () => {
  it('runs to the completion day, also when that day has no check-ins', () => {
    expect(completedTrendOf([report('2027-01-14', 4)], '2027-01-15')).toEqual([
      ['2027-01-14', 4],
      ['2027-01-15', null],
    ]);
  });

  // A move to a western time zone can put the completion before the day of a sent check-in.
  it('runs to the latest check-in when it is later than the completion day', () => {
    const reports = [report('2027-01-12', 2), report('2027-01-11', 4)];

    expect(completedTrendOf(reports, '2027-01-11')).toEqual([
      ['2027-01-11', 4],
      ['2027-01-12', 2],
    ]);
  });

  it('leaves a working day between two check-in days empty', () => {
    const reports = [report('2027-01-13', 5), report('2027-01-13', 4), report('2027-01-15', 3)];

    expect(completedTrendOf(reports, '2027-01-15')).toEqual([
      ['2027-01-13', 4.5],
      ['2027-01-14', null],
      ['2027-01-15', 3],
    ]);
  });

  it('is empty for a sprint without check-ins', () => {
    expect(completedTrendOf([], '2027-01-15')).toEqual([]);
  });
});
