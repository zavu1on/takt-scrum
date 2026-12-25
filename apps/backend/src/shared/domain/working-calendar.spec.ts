import { describe, expect, it } from 'vitest';
import { CalendarDate } from './calendar-date.js';
import { WorkingCalendar } from './working-calendar.js';
import { WorkingDays } from './working-days.js';

const aCalendar = ({ timeZone = 'Europe/Moscow', days = [1, 2, 3, 4, 5] } = {}) =>
  new WorkingCalendar(timeZone, WorkingDays.fromDays(days));
const day = (text: string) => CalendarDate.parse(text);

describe('WorkingCalendar', () => {
  describe('day of a moment', () => {
    const dayOf = (calendar: WorkingCalendar, moment: string) =>
      calendar.dayOf(new Date(moment)).toString();

    it('takes the day of the organization, even when UTC is still on the day before', () => {
      expect(dayOf(aCalendar(), '2027-01-10T21:30:00Z')).toBe('2027-01-11');
    });

    it('splits the events around local midnight between two days', () => {
      expect(dayOf(aCalendar(), '2027-01-08T20:59:00Z')).toBe('2027-01-08');
      expect(dayOf(aCalendar(), '2027-01-08T21:00:00Z')).toBe('2027-01-09');
    });

    it('keeps the days right when the clocks move forward', () => {
      const berlin = aCalendar({ timeZone: 'Europe/Berlin' });
      expect(dayOf(berlin, '2027-03-27T23:00:00Z')).toBe('2027-03-28');
      expect(dayOf(berlin, '2027-03-28T21:59:00Z')).toBe('2027-03-28');
      expect(dayOf(berlin, '2027-03-28T22:00:00Z')).toBe('2027-03-29');
    });
  });

  describe('working day', () => {
    it('is not Saturday when the team works from Monday to Friday', () => {
      expect(aCalendar().isWorkingDay(day('2027-01-09'))).toBe(false);
    });

    it('is Saturday when Saturday is in the working days', () => {
      const calendar = aCalendar({ days: [1, 2, 3, 4, 5, 6] });
      expect(calendar.isWorkingDay(day('2027-01-09'))).toBe(true);
    });
  });

  describe('previous working day', () => {
    const previous = (calendar: WorkingCalendar, text: string) =>
      calendar.previousWorkingDay(day(text)).toString();

    it('is yesterday when yesterday was a working day', () => {
      expect(previous(aCalendar(), '2027-01-12')).toBe('2027-01-11');
    });

    it('is Friday on Monday, because the weekend is skipped', () => {
      expect(previous(aCalendar(), '2027-01-11')).toBe('2027-01-08');
    });

    it('is a week ago when the team works one day a week', () => {
      expect(previous(aCalendar({ days: [3] }), '2027-01-13')).toBe('2027-01-06');
    });
  });

  describe('count of working days', () => {
    const count = (from: string, to: string) => aCalendar().countWorkingDays(day(from), day(to));

    it('includes both ends and skips the weekend between them', () => {
      expect(count('2027-01-07', '2027-01-12')).toBe(4);
    });

    it('is 1 for a range of one working day and 0 for a weekend', () => {
      expect(count('2027-01-07', '2027-01-07')).toBe(1);
      expect(count('2027-01-09', '2027-01-10')).toBe(0);
    });

    it('is 0 for an empty range, which ends before it starts', () => {
      expect(count('2027-01-12', '2027-01-07')).toBe(0);
    });
  });
});
