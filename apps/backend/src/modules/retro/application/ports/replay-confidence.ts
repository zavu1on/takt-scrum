import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../../shared/domain/working-calendar.js';

export interface ReplayConfidenceRequest {
  sprintId: string;
  /** The day of the organization on which the sprint was completed. */
  completedOn: CalendarDate;
  calendar: WorkingCalendar;
}

export interface ReplayConfidenceDay {
  date: CalendarDate;
  averageConfidence: number | null;
}

/** Reads the confidence trend of a completed sprint through the check-ins context. */
export abstract class ReplayConfidence {
  /** @returns the days from the first check-in of the sprint; empty without check-ins */
  abstract ofCompleted(request: ReplayConfidenceRequest): Promise<ReplayConfidenceDay[]>;
}
