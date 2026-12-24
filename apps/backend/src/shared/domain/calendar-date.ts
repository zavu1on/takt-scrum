import { InvalidCalendarDateError } from './calendar.errors.js';

const DAY_MS = 86_400_000;
// Years above 2999 would print with a sign and 6 digits (+010000-01-01) after addDays.
const LATEST_YEAR = 2999;
const FORMAT = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A day without time. Math runs on UTC midnight, so daylight saving time never moves a day. */
export class CalendarDate {
  private constructor(private readonly utcMidnight: number) {}

  /** @throws InvalidCalendarDateError when the text is not an existing day */
  static parse(text: string): CalendarDate {
    const match = FORMAT.exec(text);
    if (!match) {
      throw new InvalidCalendarDateError(`Not a calendar date: ${text}`);
    }
    const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (year > LATEST_YEAR) {
      throw new InvalidCalendarDateError(`Year is after ${LATEST_YEAR}: ${text}`);
    }
    const time = Date.UTC(year, month - 1, day);
    const date = new Date(time);
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      throw new InvalidCalendarDateError(`Not a calendar date: ${text}`);
    }
    return new CalendarDate(time);
  }

  /** @returns the day in the given IANA time zone at the given moment */
  static todayIn(timeZone: string, now: Date): CalendarDate {
    // The en-CA locale formats a date as YYYY-MM-DD.
    return CalendarDate.parse(new Intl.DateTimeFormat('en-CA', { timeZone }).format(now));
  }

  /** 1 is Monday and 7 is Sunday. */
  get isoWeekday(): number {
    // `getUTCDay` returns 0 for Sunday.
    return new Date(this.utcMidnight).getUTCDay() || 7;
  }

  addDays(days: number): CalendarDate {
    return new CalendarDate(this.utcMidnight + days * DAY_MS);
  }

  isBefore(other: CalendarDate): boolean {
    return this.utcMidnight < other.utcMidnight;
  }

  equals(other: CalendarDate): boolean {
    return this.utcMidnight === other.utcMidnight;
  }

  toString(): string {
    return new Date(this.utcMidnight).toISOString().slice(0, 10);
  }
}
