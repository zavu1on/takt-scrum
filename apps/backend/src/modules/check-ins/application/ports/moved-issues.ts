import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../../shared/domain/working-calendar.js';

/** An issue with its current title and status. */
export interface MovedIssue {
  key: string;
  title: string;
  status: string;
}

export interface MovedIssuesCriteria {
  projectId: string;
  projectKey: string;
  userId: string;
  calendar: WorkingCalendar;
  day: CalendarDate;
}

/** Issues of the issues context. */
export abstract class MovedIssues {
  /**
   * @returns the issues whose status the user changed on the day, one per issue, in the order of the
   *   last change
   */
  abstract movedOn(criteria: MovedIssuesCriteria): Promise<MovedIssue[]>;
}
