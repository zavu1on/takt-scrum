import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import type { PulseConfig } from './pulse-config.js';
import { type PulseZones, zoneOf } from './sprint-pulse.js';

export interface PulseCardiogramInput {
  /** The first and the last day of the sprint, both included. */
  period: { start: CalendarDate; end: CalendarDate };
  /** The day of the organization on which the sprint was started. */
  startedOn: CalendarDate;
  calendar: WorkingCalendar;
  today: CalendarDate;
  snapshots: readonly { date: CalendarDate; score: number }[];
  /** The score of the Pulse at this moment. */
  score: number;
  config: PulseConfig;
}

/** A future day and a past day without a snapshot have neither a score nor a zone. */
export type PulseCardiogramDay = { date: CalendarDate } & (
  | { score: number; zone: PulseZones }
  | { score: null; zone: null }
);

/** The Pulse of a sprint day by day. */
export class PulseCardiogram {
  private constructor(
    readonly today: CalendarDate,
    readonly days: readonly PulseCardiogramDay[],
  ) {}

  static of(input: PulseCardiogramInput): PulseCardiogram {
    const { period, calendar, today, config } = input;
    const days: PulseCardiogramDay[] = [];
    const start = input.startedOn.isBefore(period.start) ? input.startedOn : period.start;
    const first = today.isBefore(start) ? today : start;
    const last = period.end.isBefore(today) ? today : period.end;
    for (let date = first; !last.isBefore(date); date = date.addDays(1)) {
      // A snapshot of a later day (after a move to a western time zone) waits for its day.
      const snapshot = date.isBefore(today)
        ? input.snapshots.find((taken) => taken.date.equals(date))
        : undefined;
      const listed = calendar.isWorkingDay(date) || date.equals(today) || snapshot !== undefined;
      if (!listed) continue;
      const score = date.equals(today) ? input.score : (snapshot?.score ?? null);
      days.push(
        score === null ? { date, score, zone: null } : { date, score, zone: zoneOf(score, config) },
      );
    }
    return new PulseCardiogram(today, days);
  }
}
