import { describe, expect, it } from 'vitest';
import { WorkingCalendar } from '../src/shared/domain/working-calendar.js';
import { WorkingDays } from '../src/shared/domain/working-days.js';
import { DemoDays } from './demo-days.js';

const calendar = new WorkingCalendar('Europe/Moscow', WorkingDays.default());
/** @param moment in the time of Moscow, without the offset */
const run = (moment: string) => DemoDays.of(new Date(`${moment}+03:00`), calendar);

// 2027-01-11 is a Monday.
describe('DemoDays', () => {
  it('ends the history on Friday when the command runs on Monday, even just after midnight', () => {
    expect(run('2027-01-11T00:30:00').back(1).toString()).toBe('2027-01-08');
  });

  it('never takes the day of the run', () => {
    expect(run('2027-01-13T23:30:00').back(1).toString()).toBe('2027-01-12');
  });

  it('counts working days back over weekends', () => {
    const days = run('2027-01-13T12:00:00');

    expect(days.back(2).toString()).toBe('2027-01-11');
    expect(days.back(3).toString()).toBe('2027-01-08');
    expect(days.back(8).toString()).toBe('2027-01-01');
  });

  it('gives the same past for a run on Saturday, Sunday and the next Monday', () => {
    for (const day of ['2027-01-16', '2027-01-17', '2027-01-18']) {
      expect(run(`${day}T12:00:00`).back(1).toString()).toBe('2027-01-15');
    }
  });

  it('starts the days from the run on with the first working day', () => {
    expect(run('2027-01-13T12:00:00').offset(0).toString()).toBe('2027-01-13');
    expect(run('2027-01-16T12:00:00').offset(0).toString()).toBe('2027-01-18');
    expect(run('2027-01-16T12:00:00').offset(4).toString()).toBe('2027-01-22');
    expect(run('2027-01-16T12:00:00').offset(-1).toString()).toBe('2027-01-15');
  });

  it('gives the moment of a time of day in the zone of the organization', () => {
    const days = run('2027-01-13T12:00:00');

    expect(days.moment(-1, '18:00').toISOString()).toBe('2027-01-12T15:00:00.000Z');
  });
});
