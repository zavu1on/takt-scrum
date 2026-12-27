import type { CalendarDate } from '../../../shared/domain/calendar-date.js';

/** The Pulse of an active sprint has moved into the arrhythmia zone. */
export interface SprintArrhythmia {
  organizationId: string;
  projectId: string;
  sprintId: string;
  /** The day of the organization for which the Pulse was measured. */
  day: CalendarDate;
  score: number;
  occurredAt: Date;
}

/** An explicit member of the project of the sprint. */
export interface SprintMember {
  userId: string;
  /** The role in the project: `lead`, `member` or `viewer`. */
  role: string;
  scrumRole: string | null;
}
