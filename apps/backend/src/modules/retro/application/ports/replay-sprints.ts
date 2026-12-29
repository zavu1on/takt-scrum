import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';

/** A time in which an issue was in the sprint, from `from` up to `to`. */
export interface ReplayStay {
  issueId: string;
  from: Date;
  to: Date;
}

/** What the replay needs to know about a completed sprint. */
export interface ReplaySprint {
  /** The first and the last day of the sprint, both included. */
  period: { start: CalendarDate; end: CalendarDate };
  startedAt: Date;
  completedAt: Date;
  /** Null for a sprint completed without a Pulse. */
  finalPulse: { score: number; zone: string } | null;
  /** One issue may have several stays. */
  stays: readonly ReplayStay[];
}

/** Reads the facts of a completed sprint through the sprints context. */
export abstract class ReplaySprints {
  /** It does not check the status, so the caller makes sure that the sprint is completed. */
  abstract find(projectId: string, sprintId: string): Promise<ReplaySprint>;
}
