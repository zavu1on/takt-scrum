import type { CalendarDate } from '../src/shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../src/shared/domain/working-calendar.js';

/** The zone of the demo organization does not move its clock, so the offset is a constant. */
const UTC_OFFSET = '+03:00';

/**
 * The working days of the demo, counted from the day of the run. That day is never part of the
 * history, so the story looks the same on any weekday and at any hour.
 */
export class DemoDays {
  private constructor(
    private readonly today: CalendarDate,
    private readonly calendar: WorkingCalendar,
  ) {}

  static of(now: Date, calendar: WorkingCalendar): DemoDays {
    return new DemoDays(calendar.dayOf(now), calendar);
  }

  /** @returns the working day `n` working days before the day of the run */
  back(n: number): CalendarDate {
    let day = this.today;
    for (let step = 0; step < n; step += 1) day = this.calendar.previousWorkingDay(day);
    return day;
  }

  /**
   * @returns for a negative offset the same day as `back`; 0 is the first working day from the
   * day of the run on, and a positive offset counts working days after it
   */
  offset(offset: number): CalendarDate {
    if (offset < 0) return this.back(-offset);
    let day = this.today;
    while (!this.calendar.isWorkingDay(day)) day = day.addDays(1);
    for (let step = 0; step < offset; step += 1) {
      do day = day.addDays(1);
      while (!this.calendar.isWorkingDay(day));
    }
    return day;
  }

  /**
   * @param time in the form HH:MM in the zone of the organization
   * @returns the moment of that time on the day of the offset
   */
  moment(offset: number, time: string): Date {
    return new Date(`${this.offset(offset).toString()}T${time}:00${UTC_OFFSET}`);
  }
}
