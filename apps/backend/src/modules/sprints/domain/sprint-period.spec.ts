import { describe, expect, it } from 'vitest';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { SprintEndsBeforeStartError } from './sprints.errors.js';
import { SprintPeriod } from './sprint-period.js';

const day = (value: string) => CalendarDate.parse(value);

describe('SprintPeriod', () => {
  it('rejects an end before the start', () => {
    expect(() => new SprintPeriod(day('2027-01-17'), day('2027-01-04'))).toThrow(
      SprintEndsBeforeStartError,
    );
  });

  it('accepts a period of one day', () => {
    const period = new SprintPeriod(day('2027-01-04'), day('2027-01-04'));
    expect(period.start.toString()).toBe('2027-01-04');
    expect(period.end.toString()).toBe('2027-01-04');
  });

  describe('following', () => {
    const today = day('2027-01-04');

    it('starts today when the project has no sprints', () => {
      const period = SprintPeriod.following(null, today, 14);
      expect(period.start.toString()).toBe('2027-01-04');
      expect(period.end.toString()).toBe('2027-01-17');
    });

    it('starts the day after the latest end', () => {
      const period = SprintPeriod.following(day('2027-01-17'), today, 14);
      expect(period.start.toString()).toBe('2027-01-18');
      expect(period.end.toString()).toBe('2027-01-31');
    });

    it('starts today when the latest end is in the past', () => {
      const period = SprintPeriod.following(day('2027-01-17'), day('2027-03-01'), 14);
      expect(period.start.toString()).toBe('2027-03-01');
      expect(period.end.toString()).toBe('2027-03-14');
    });

    it('counts the last day into the sprint length', () => {
      const period = SprintPeriod.following(null, today, 7);
      expect(period.start.toString()).toBe('2027-01-04');
      expect(period.end.toString()).toBe('2027-01-10');
    });
  });
});
