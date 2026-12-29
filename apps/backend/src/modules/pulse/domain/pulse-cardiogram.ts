import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import type { PulseConfig } from './pulse-config.js';
import { type PulseZones, zoneOf } from './sprint-pulse.js';

interface CardiogramDaysInput {
  /** The first and the last day of the sprint, both included. */
  period: { start: CalendarDate; end: CalendarDate };
  /** The day of the organization on which the sprint was started. */
  startedOn: CalendarDate;
  calendar: WorkingCalendar;
  snapshots: readonly { date: CalendarDate; score: number }[];
  config: PulseConfig;
}

export interface PulseCardiogramInput extends CardiogramDaysInput {
  today: CalendarDate;
  /** The score of the Pulse at this moment. */
  score: number;
}

/** The score of one day with its zone. */
export interface CardiogramValue {
  score: number;
  zone: PulseZones;
}

/** A future day and a past day without a snapshot have neither a score nor a zone. */
export type PulseCardiogramDay = { date: CalendarDate } & (
  | { score: number; zone: PulseZones }
  | { score: null; zone: null }
);

export interface CompletedCardiogramInput extends CardiogramDaysInput {
  /** The day of the organization on which the sprint was completed. */
  completedOn: CalendarDate;
  /** The Pulse saved at the completion, or null for a sprint completed without one. */
  final: CardiogramValue | null;
}

/** The Pulse of a sprint day by day. */
export class PulseCardiogram {
  private constructor(
    /** The current day of an active sprint, or the day on which the sprint was completed. */
    readonly today: CalendarDate,
    readonly days: readonly PulseCardiogramDay[],
  ) {}

  static of(input: PulseCardiogramInput): PulseCardiogram {
    const { today, score, config } = input;
    const value = { score, zone: zoneOf(score, config) };
    return new PulseCardiogram(today, daysOf(input, today, value));
  }

  /**
   * The graph of a completed sprint: the completion day takes the place of today.
   * @returns the graph, or null when no day has a score
   */
  static ofCompleted(input: CompletedCardiogramInput): PulseCardiogram | null {
    const { completedOn, final } = input;
    const days = daysOf(input, completedOn, final);
    if (days.every((day) => day.score === null)) return null;
    return new PulseCardiogram(completedOn, days);
  }
}

/**
 * The days from the start to the end date, and further to the current day when it is later.
 * @param current today of an active sprint, or the completion day
 * @param value what the current day shows; without it the day shows its snapshot
 */
function daysOf(
  input: CardiogramDaysInput,
  current: CalendarDate,
  value: CardiogramValue | null,
): PulseCardiogramDay[] {
  const { period, calendar, config } = input;
  const days: PulseCardiogramDay[] = [];
  const start = input.startedOn.isBefore(period.start) ? input.startedOn : period.start;
  const first = current.isBefore(start) ? current : start;
  const last = period.end.isBefore(current) ? current : period.end;
  for (let date = first; !last.isBefore(date); date = date.addDays(1)) {
    // A snapshot of a later day (after a move to a western time zone) waits for its day.
    const snapshot = current.isBefore(date)
      ? undefined
      : input.snapshots.find((taken) => taken.date.equals(date));
    const isCurrent = date.equals(current);
    if (!calendar.isWorkingDay(date) && !isCurrent && snapshot === undefined) continue;
    const saved = snapshot && { score: snapshot.score, zone: zoneOf(snapshot.score, config) };
    const shown = isCurrent ? (value ?? saved) : saved;
    days.push(shown ? { date, ...shown } : { date, score: null, zone: null });
  }
  return days;
}
