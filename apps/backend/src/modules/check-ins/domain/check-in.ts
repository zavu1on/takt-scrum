import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import type { CheckInText } from './check-in-text.js';
import {
  CheckInSprintNotActiveError,
  MissingBlockersTextError,
  NotWorkingDayError,
} from './check-ins.errors.js';
import type { Confidence } from './confidence.js';
import type { LinkedIssues } from './linked-issues.js';

export interface CheckInAnswers {
  doneText: CheckInText;
  planText: CheckInText;
  blockersText: CheckInText | null;
  confidence: Confidence;
  linkedIssues: LinkedIssues;
}

export interface CheckInState extends CheckInAnswers {
  id: string;
  organizationId: string;
  sprintId: string;
  userId: string;
  /** The day in the organization time zone. */
  date: CalendarDate;
  createdAt: Date;
}

export interface SendCheckInInput {
  id: string;
  organizationId: string;
  sprint: { id: string; isActive: boolean };
  userId: string;
  answers: CheckInAnswers;
  calendar: WorkingCalendar;
  now: Date;
}

/** The daily report of one person in one sprint. */
export class CheckIn {
  private constructor(private readonly state: CheckInState) {}

  /**
   * Creates the check-in of today. The dates of the sprint do not matter, only its status.
   * The rule of one check-in per day is kept by the repository.
   * @throws CheckInSprintNotActiveError when the sprint is not active
   * @throws NotWorkingDayError when today is not a working day of the organization
   * @throws MissingBlockersTextError when issues are named without the blockers text
   */
  static send(input: SendCheckInInput): CheckIn {
    const { id, organizationId, sprint, userId, answers, calendar, now } = input;
    if (!sprint.isActive) {
      throw new CheckInSprintNotActiveError('Only an active sprint takes check-ins');
    }
    const date = calendar.dayOf(now);
    if (!calendar.isWorkingDay(date)) {
      throw new NotWorkingDayError('A check-in can be sent only on a working day');
    }
    if (!answers.linkedIssues.isEmpty && answers.blockersText === null) {
      throw new MissingBlockersTextError('Named issues need the blockers text');
    }
    return new CheckIn({
      ...answers,
      id,
      organizationId,
      sprintId: sprint.id,
      userId,
      date,
      createdAt: now,
    });
  }

  /** @returns true when the sprint takes check-ins on the day of `now` */
  static isOpen(sprint: { isActive: boolean }, calendar: WorkingCalendar, now: Date): boolean {
    return sprint.isActive && calendar.isWorkingDay(calendar.dayOf(now));
  }

  /** Restores a stored check-in. The rules of sending are not checked. */
  static restore(state: CheckInState): CheckIn {
    return new CheckIn(state);
  }

  get id(): string {
    return this.state.id;
  }
  get organizationId(): string {
    return this.state.organizationId;
  }
  get sprintId(): string {
    return this.state.sprintId;
  }
  get userId(): string {
    return this.state.userId;
  }
  get date(): CalendarDate {
    return this.state.date;
  }
  get createdAt(): Date {
    return this.state.createdAt;
  }
  get doneText(): CheckInText {
    return this.state.doneText;
  }
  get planText(): CheckInText {
    return this.state.planText;
  }
  get blockersText(): CheckInText | null {
    return this.state.blockersText;
  }
  get confidence(): Confidence {
    return this.state.confidence;
  }
  get linkedIssues(): LinkedIssues {
    return this.state.linkedIssues;
  }
}
