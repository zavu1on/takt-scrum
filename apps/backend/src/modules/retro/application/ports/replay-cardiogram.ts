import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../../shared/domain/working-calendar.js';
import type { ReplaySprint } from './replay-sprints.js';

export interface ReplayCardiogramRequest extends Omit<ReplaySprint, 'stays'> {
  sprintId: string;
  calendar: WorkingCalendar;
}

/** A day without a Pulse has neither a score nor a zone. */
export interface ReplayCardiogramDay {
  date: CalendarDate;
  score: number | null;
  zone: string | null;
}

/** Reads the Pulse graph of a completed sprint through the pulse context. */
export abstract class ReplayCardiogram {
  /** @returns the graph, or null when no day of the sprint has a score */
  abstract ofCompleted(
    request: ReplayCardiogramRequest,
  ): Promise<{ days: readonly ReplayCardiogramDay[] } | null>;
}
