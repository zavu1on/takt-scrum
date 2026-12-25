import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../shared/domain/working-calendar.js';

/** The days whose check-ins count: the last working days, today included when it is one. */
export class ConfidenceWindow {
  private constructor(
    readonly from: CalendarDate,
    readonly to: CalendarDate,
  ) {}

  static of(calendar: WorkingCalendar, today: CalendarDate, days: number): ConfidenceWindow {
    let from = calendar.isWorkingDay(today) ? today : calendar.previousWorkingDay(today);
    for (let counted = 1; counted < days; counted += 1) {
      from = calendar.previousWorkingDay(from);
    }
    return new ConfidenceWindow(from, today);
  }

  contains(day: CalendarDate): boolean {
    return !day.isBefore(this.from) && !this.to.isBefore(day);
  }
}
