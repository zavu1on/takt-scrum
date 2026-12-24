import { describe, expect, it } from 'vitest';
import { CalendarDate } from './calendar-date.js';
import { InvalidCalendarDateError } from './calendar.errors.js';

describe('CalendarDate', () => {
  it('parses an existing day', () => {
    expect(CalendarDate.parse('2027-01-04').toString()).toBe('2027-01-04');
  });

  it('rejects a day that does not exist', () => {
    expect(() => CalendarDate.parse('2027-02-30')).toThrow(InvalidCalendarDateError);
  });

  it('accepts the latest supported day', () => {
    expect(CalendarDate.parse('2999-12-31').toString()).toBe('2999-12-31');
  });

  it('rejects a day after the latest supported year', () => {
    expect(() => CalendarDate.parse('3000-01-01')).toThrow(InvalidCalendarDateError);
  });

  it('rejects a text that is not a date', () => {
    expect(() => CalendarDate.parse('4 Jan 2027')).toThrow(InvalidCalendarDateError);
  });

  it('takes today in the time zone of the organization', () => {
    const now = new Date('2027-01-04T16:00:00Z');
    expect(CalendarDate.todayIn('Asia/Tokyo', now).toString()).toBe('2027-01-05');
    expect(CalendarDate.todayIn('Europe/Moscow', now).toString()).toBe('2027-01-04');
  });

  it('adds days across the end of a month', () => {
    expect(CalendarDate.parse('2027-01-31').addDays(1).toString()).toBe('2027-02-01');
  });

  it('adds days across the end of a year', () => {
    expect(CalendarDate.parse('2027-12-31').addDays(1).toString()).toBe('2028-01-01');
  });

  it('subtracts days with a negative count', () => {
    expect(CalendarDate.parse('2027-01-01').addDays(-1).toString()).toBe('2026-12-31');
  });

  it('knows which of two days is earlier', () => {
    const a = CalendarDate.parse('2027-01-04');
    const b = CalendarDate.parse('2027-01-05');
    expect(a.isBefore(b)).toBe(true);
    expect(b.isBefore(a)).toBe(false);
    expect(a.isBefore(a)).toBe(false);
  });

  it('compares days by value', () => {
    expect(CalendarDate.parse('2027-01-04').equals(CalendarDate.parse('2027-01-04'))).toBe(true);
  });

  it('numbers the weekdays from 1 for Monday to 7 for Sunday', () => {
    expect(CalendarDate.parse('2027-01-04').isoWeekday).toBe(1);
    expect(CalendarDate.parse('2027-01-09').isoWeekday).toBe(6);
    expect(CalendarDate.parse('2027-01-10').isoWeekday).toBe(7);
  });
});
