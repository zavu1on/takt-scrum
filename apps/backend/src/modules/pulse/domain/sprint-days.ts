import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../shared/domain/working-calendar.js';

export interface SprintDaysInput {
  /** The first and the last day of the sprint, both included. */
  period: { start: CalendarDate; end: CalendarDate };
  calendar: WorkingCalendar;
  today: CalendarDate;
}

/** The working days of a sprint: how many have passed and how many it has in all. */
export class SprintDays {
  private constructor(
    readonly elapsed: number,
    readonly total: number,
  ) {}

  static of({ period, calendar, today }: SprintDaysInput): SprintDays {
    const yesterday = today.addDays(-1);
    const lastElapsed = period.end.isBefore(yesterday) ? period.end : yesterday;
    return new SprintDays(
      calendar.countWorkingDays(period.start, lastElapsed),
      calendar.countWorkingDays(period.start, period.end),
    );
  }
}
