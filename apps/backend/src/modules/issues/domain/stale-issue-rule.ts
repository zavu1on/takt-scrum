import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { IssueAging } from './issue-aging.js';
import { IssueStatuses } from './issue-enums.js';

/**
 * Says whether an issue in work has stopped moving. Only a status change counts as movement.
 */
export class StaleIssueRule {
  /** Working days without a status change that an issue in work may have and still count as moving. */
  static readonly MAX_QUIET_WORKING_DAYS = 2;

  /**
   * @param today the current day of the organization
   * @returns the days without a status change, today included, and the level of the mark, or `null`
   * when the issue is not in progress or in review or has 2 such working days at most
   */
  agingOf(
    issue: { status: IssueStatuses; statusChangedAt: Date },
    calendar: WorkingCalendar,
    today: CalendarDate,
  ): IssueAging | null {
    if (issue.status !== IssueStatuses.InProgress && issue.status !== IssueStatuses.Review) {
      return null;
    }
    const firstQuietDay = calendar.dayOf(issue.statusChangedAt).addDays(1);
    const days = calendar.countWorkingDays(firstQuietDay, today);
    if (days <= StaleIssueRule.MAX_QUIET_WORKING_DAYS) return null;
    return IssueAging.of(days, StaleIssueRule.MAX_QUIET_WORKING_DAYS);
  }

  /** @returns whether the issue has an aging mark */
  isStale(
    issue: { status: IssueStatuses; statusChangedAt: Date },
    calendar: WorkingCalendar,
    today: CalendarDate,
  ): boolean {
    return this.agingOf(issue, calendar, today) !== null;
  }
}
