import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { WorkingDays } from '../../../shared/domain/working-days.js';
import { SprintDays } from './sprint-days.js';

const calendar = new WorkingCalendar('UTC', WorkingDays.default());
const day = (text: string) => CalendarDate.parse(text);

function daysOn(today: string, start = '2027-01-04', end = '2027-01-17'): SprintDays {
  return SprintDays.of({
    period: { start: day(start), end: day(end) },
    calendar,
    today: day(today),
  });
}

describe('Elapsed working days of a sprint', () => {
  it('counts the working days from the start to yesterday, so today is not elapsed', () => {
    expect(daysOn('2027-01-04').elapsed).toBe(0);
    expect(daysOn('2027-01-09').elapsed).toBe(5);
    expect(daysOn('2027-01-11').elapsed).toBe(5);
    expect(daysOn('2027-01-11').total).toBe(10);
  });

  it('counts all the working days of the sprint once its end date has passed', () => {
    expect(daysOn('2027-01-15').elapsed).toBe(9);
    expect(daysOn('2027-01-20').elapsed).toBe(10);
  });

  it('counts no elapsed day before the start date', () => {
    expect(daysOn('2027-01-08', '2027-01-11', '2027-01-24').elapsed).toBe(0);
  });
});
