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
}
