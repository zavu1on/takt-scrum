import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { IssueStatuses } from './issue-enums.js';

/**
 * Says whether an issue in work has stopped moving. Only a status change counts as movement.
 */
export class StaleIssueRule {
  /** Working days without a status change that an issue in work may have and still count as moving. */
  static readonly MAX_QUIET_WORKING_DAYS = 2;

  /**
   * @param today the current day of the organization
   * @returns whether more than 2 working days have come after the day of the last status change,
   * today included, while the issue is in progress or in review
   */
  isStale(
    issue: { status: IssueStatuses; statusChangedAt: Date },
    calendar: WorkingCalendar,
    today: CalendarDate,
  ): boolean {
    if (issue.status !== IssueStatuses.InProgress && issue.status !== IssueStatuses.Review) {
      return false;
    }
    const firstQuietDay = calendar.dayOf(issue.statusChangedAt).addDays(1);
    return calendar.countWorkingDays(firstQuietDay, today) > StaleIssueRule.MAX_QUIET_WORKING_DAYS;
  }
}
