import { CalendarDate } from './calendar-date.js';
import type { WorkingDays } from './working-days.js';

/** The days that an organization works by: its time zone and its working weekdays. */
export class WorkingCalendar {
  constructor(
    readonly timeZone: string,
    readonly workingDays: WorkingDays,
  ) {}

  /** @returns the calendar day of the moment in the time zone of the organization */
  dayOf(moment: Date): CalendarDate {
    return CalendarDate.todayIn(this.timeZone, moment);
  }

  /** @returns the hour of the moment, from 0 to 23, in the time zone of the organization */
  hourOf(moment: Date): number {
    // `h23` keeps midnight as 0; some locales print it as 24.
    const format = new Intl.DateTimeFormat('en-GB', {
      timeZone: this.timeZone,
      hour: '2-digit',
      hourCycle: 'h23',
    });
    return Number(format.format(moment));
  }

  isWorkingDay(day: CalendarDate): boolean {
    return this.workingDays.days.includes(day.isoWeekday);
  }

  /** @returns the closest working day before the given day */
  previousWorkingDay(day: CalendarDate): CalendarDate {
    // The working days are never empty, so this stops after 7 steps at most.
    let previous = day.addDays(-1);
    while (!this.isWorkingDay(previous)) {
      previous = previous.addDays(-1);
    }
    return previous;
  }

  /** @returns the number of working days from `from` to `to`, both included; 0 when `to` is earlier */
  countWorkingDays(from: CalendarDate, to: CalendarDate): number {
    let count = 0;
    for (let day = from; !to.isBefore(day); day = day.addDays(1)) {
      if (this.isWorkingDay(day)) count += 1;
    }
    return count;
  }
}
