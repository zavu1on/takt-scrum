import { describe, expect, it } from 'vitest';
import { formatSprintDates } from './format-sprint-dates';

describe('formatSprintDates', () => {
  it('writes a range inside one month in Russian', () => {
    expect(formatSprintDates('2027-01-04', '2027-01-17', 'ru')).toBe('4–17 янв.');
  });

  it('writes a range over two months with both month names', () => {
    expect(formatSprintDates('2027-01-25', '2027-02-07', 'ru')).toBe('25 янв. – 7 февр.');
  });

  it('writes a range in English', () => {
    expect(formatSprintDates('2027-01-04', '2027-01-17', 'en')).toBe('Jan 4\u2009–\u200917');
  });

  it('does not move the day in a time zone west of UTC', () => {
    const original = process.env.TZ;
    process.env.TZ = 'America/Los_Angeles';
    try {
      expect(formatSprintDates('2027-01-04', '2027-01-17', 'ru')).toBe('4–17 янв.');
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
  });
});
