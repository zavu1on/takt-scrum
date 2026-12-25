import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import type { ScopeLogEntry } from '../../domain/scope-log.js';

/** What the Pulse needs to know about a sprint. */
export interface PulseSprint {
  id: string;
  isActive: boolean;
  /** The first and the last day of the sprint, both included. */
  period: { start: CalendarDate; end: CalendarDate };
  /** The points of the commitment; 0 for a sprint that has not started. */
  committedPoints: number;
  /** Null for a sprint that has not started. */
  startedAt: Date | null;
}

/** An active sprint together with its owners. */
export interface ActivePulseSprint extends PulseSprint {
  organizationId: string;
  projectId: string;
}

export interface PulseSprintScope {
  /** From the newest entry to the oldest. */
  log: ScopeLogEntry[];
  committedIssueCount: number;
}

/** Sprints of the sprints context. */
export abstract class PulseSprints {
  /** @returns the sprint, or null when the project has no such sprint */
  abstract find(projectId: string, sprintId: string): Promise<PulseSprint | null>;

  /** @returns the active sprints of all organizations, in no particular order */
  abstract listActive(): Promise<ActivePulseSprint[]>;

  /** It does not check the sprint, so the caller finds it first. */
  abstract scope(sprintId: string): Promise<PulseSprintScope>;
}
