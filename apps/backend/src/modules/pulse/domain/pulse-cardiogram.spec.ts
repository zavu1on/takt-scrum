import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { WorkingDays } from '../../../shared/domain/working-days.js';
import { PulseCardiogram } from './pulse-cardiogram.js';
import { PulseConfig } from './pulse-config.js';

const day = (text: string) => CalendarDate.parse(text);
const snapshot = (date: string, score: number) => ({ date: day(date), score });

interface Scene {
  today: string;
  score?: number;
  startedOn?: string;
  snapshots?: { date: CalendarDate; score: number }[];
  workingDays?: number[];
}

/** "Sprint 1" from Monday 4 to Sunday 17 January 2027 with working days from Monday to Friday. */
function cardiogramOf({
  today,
  score = 100,
  startedOn = '2027-01-04',
  snapshots = [],
  workingDays = [1, 2, 3, 4, 5],
}: Scene) {
  const { days } = PulseCardiogram.of({
    period: { start: day('2027-01-04'), end: day('2027-01-17') },
    startedOn: day(startedOn),
    calendar: new WorkingCalendar('Europe/Moscow', WorkingDays.fromDays(workingDays)),
    today: day(today),
    snapshots,
    score,
    config: PulseConfig.default(),
  });
  return days.map((entry) => [entry.date.toString(), entry.score, entry.zone]);
}

const datesOf = (days: ReturnType<typeof cardiogramOf>) => days.map(([date]) => date);

describe('Pulse cardiogram', () => {
  it('has every working day of the sprint, with a score only for today on the first day', () => {
    expect(cardiogramOf({ today: '2027-01-04' })).toEqual([
      ['2027-01-04', 100, 'steady'],
      ['2027-01-05', null, null],
      ['2027-01-06', null, null],
      ['2027-01-07', null, null],
      ['2027-01-08', null, null],
      ['2027-01-11', null, null],
      ['2027-01-12', null, null],
      ['2027-01-13', null, null],
      ['2027-01-14', null, null],
      ['2027-01-15', null, null],
    ]);
  });

  it('shows the snapshots of the past days, a gap without one and the live score for today', () => {
    const snapshots = [
      snapshot('2027-01-04', 100),
      snapshot('2027-01-05', 92),
      snapshot('2027-01-06', 84),
      snapshot('2027-01-08', 72),
    ];

    expect(cardiogramOf({ today: '2027-01-11', score: 79, snapshots })).toEqual([
      ['2027-01-04', 100, 'steady'],
      ['2027-01-05', 92, 'steady'],
      ['2027-01-06', 84, 'steady'],
      ['2027-01-07', null, null],
      ['2027-01-08', 72, 'skip'],
      ['2027-01-11', 79, 'skip'],
      ['2027-01-12', null, null],
      ['2027-01-13', null, null],
      ['2027-01-14', null, null],
      ['2027-01-15', null, null],
    ]);
  });

  it('shows the live score for today instead of the snapshot of today', () => {
    const days = cardiogramOf({
      today: '2027-01-11',
      score: 56,
      snapshots: [snapshot('2027-01-11', 79)],
    });

    expect(days).toContainEqual(['2027-01-11', 56, 'skip']);
  });

  it('begins on the day of the start when the sprint was started before its start date', () => {
    const days = cardiogramOf({ today: '2027-01-04', startedOn: '2027-01-01' });

    expect(datesOf(days).slice(0, 2)).toEqual(['2027-01-01', '2027-01-04']);
  });

  it('runs to today when the sprint is overdue', () => {
    const days = cardiogramOf({ today: '2027-01-19', score: 40 });

    expect(days.slice(-3)).toEqual([
      ['2027-01-15', null, null],
      ['2027-01-18', null, null],
      ['2027-01-19', 40, 'arrhythmia'],
    ]);
  });

  it('includes today on a day off, but no other day off', () => {
    const dates = datesOf(cardiogramOf({ today: '2027-01-09' }));

    expect(dates).toContain('2027-01-09');
    expect(dates).not.toContain('2027-01-10');
  });

  it('keeps a past day with a snapshot that is no longer a working day', () => {
    const days = cardiogramOf({
      today: '2027-01-11',
      workingDays: [1, 2, 3, 4],
      snapshots: [snapshot('2027-01-08', 72)],
    });

    expect(days).toContainEqual(['2027-01-08', 72, 'skip']);
    expect(datesOf(days)).not.toContain('2027-01-15');
  });

  it.each([
    [80, 'steady'],
    [79, 'skip'],
    [50, 'skip'],
    [49, 'arrhythmia'],
  ])('gives a day with the score %i the zone %s', (score, zone) => {
    const days = cardiogramOf({
      today: '2027-01-05',
      score,
      snapshots: [snapshot('2027-01-04', score)],
    });

    expect(days.slice(0, 2)).toEqual([
      ['2027-01-04', score, zone],
      ['2027-01-05', score, zone],
    ]);
  });

  // After a move to a western time zone "today" can be earlier than the day of a taken snapshot.
  it('does not show a snapshot of a day that is later than today', () => {
    const days = cardiogramOf({
      today: '2027-01-11',
      snapshots: [snapshot('2027-01-12', 72), snapshot('2027-01-16', 60)],
    });

    expect(days).toContainEqual(['2027-01-12', null, null]);
    expect(datesOf(days)).not.toContain('2027-01-16');
  });

  // A move to a western time zone can put "today" before the day on which the sprint was started.
  it('begins today when today is earlier than the start date and the day of the start', () => {
    const days = cardiogramOf({ today: '2027-01-03', score: 100 });

    expect(days[0]).toEqual(['2027-01-03', 100, 'steady']);
  });
});
