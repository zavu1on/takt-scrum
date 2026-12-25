import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../../shared/domain/working-calendar.js';
import type { PulseIssue } from '../../domain/pulse-issue.js';

export interface PulseIssuesRequest {
  projectId: string;
  sprintId: string;
  /** With `today` it says which issues are stale. */
  calendar: WorkingCalendar;
  today: CalendarDate;
}

/** Issues of the issues context. */
export abstract class PulseIssues {
  /** @returns the issues that are in the sprint now and are not deleted, in no particular order */
  abstract list(request: PulseIssuesRequest): Promise<PulseIssue[]>;
}
