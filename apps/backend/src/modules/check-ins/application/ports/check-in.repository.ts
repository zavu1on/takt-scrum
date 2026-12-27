import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import type { CheckIn } from '../../domain/check-in.js';
import type { ConfidenceReport } from '../../domain/confidence-trend.js';

/** The confidence that one person reported on one day. */
export interface AuthoredConfidenceReport extends ConfidenceReport {
  userId: string;
}

/** Stored check-ins. */
export abstract class CheckInRepository {
  /**
   * Keeps one check-in per sprint, user and day, also for two concurrent calls.
   * @throws CheckInAlreadySentError when such a check-in exists
   */
  abstract add(checkIn: CheckIn): Promise<void>;

  /** @returns the check-in of the user in the sprint on that day, or null */
  abstract find(sprintId: string, userId: string, date: CalendarDate): Promise<CheckIn | null>;

  /** @returns the check-ins of the sprint on that day, in the order of sending */
  abstract listByDay(sprintId: string, date: CalendarDate): Promise<CheckIn[]>;

  /** @returns the day and the confidence of every check-in of the sprint, without the texts */
  abstract confidenceByDay(sprintId: string): Promise<ConfidenceReport[]>;

  /**
   * @returns the author, day and confidence of the check-ins of the sprint from `from` to `to`,
   * both included, in no particular order
   */
  abstract reportsBetween(
    sprintId: string,
    from: CalendarDate,
    to: CalendarDate,
  ): Promise<AuthoredConfidenceReport[]>;
}
