import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import type { SprintPeriod } from './sprint-period.js';
import { SprintTooLongForBurndownError } from './sprints.errors.js';

const MAX_DAYS = 366;

export interface BurndownPeriodInput {
  period: SprintPeriod;
  calendar: WorkingCalendar;
  startedAt: Date;
  /** Null while the sprint is active. */
  completedAt: Date | null;
  now: Date;
}

export interface BurndownIdealDay {
  date: CalendarDate;
  working: boolean;
  /** The planned remaining work at the end of the day; not rounded. */
  ideal: number;
}

/** Tells if a record made at this moment counts for a point of the chart. */
export type BurndownCutoff = (at: Date) => boolean;

interface PeriodDay {
  date: CalendarDate;
  working: boolean;
  /** Working days of the sprint that have passed by the end of this day. */
  elapsed: number;
}

/** The days of a burndown chart and the ideal line over them. */
export class BurndownPeriod {
  // Finding the day of a moment is slow, and every point of the chart asks about every record.
  private readonly recordDays = new Map<number, CalendarDate>();

  private constructor(
    private readonly calendar: WorkingCalendar,
    private readonly startedAt: Date,
    private readonly completedAt: Date | null,
    private readonly days: readonly PeriodDay[],
    private readonly sprint: SprintPeriod,
    private readonly total: number,
    /** The day of the start in the time zone of the organization. */
    readonly startDay: CalendarDate,
    /** The last day with remaining work: today, or the completion day. */
    readonly lastRemainingDay: CalendarDate,
    /** Null for a completed sprint. */
    readonly today: CalendarDate | null,
  ) {}

  /** @throws SprintTooLongForBurndownError when the chart would have more than 366 days */
  static of({
    period,
    calendar,
    startedAt,
    completedAt,
    now,
  }: BurndownPeriodInput): BurndownPeriod {
    const startDay = calendar.dayOf(startedAt);
    const lastRemainingDay = calendar.dayOf(completedAt ?? now);
    const first = startDay.isBefore(period.start) ? startDay : period.start;
    const last = period.end.isBefore(lastRemainingDay) ? lastRemainingDay : period.end;
    // Checked before any loop over the days, so that a huge range costs nothing.
    if (first.addDays(MAX_DAYS - 1).isBefore(last)) {
      throw new SprintTooLongForBurndownError(`A burndown has at most ${MAX_DAYS} days`);
    }

    const days: PeriodDay[] = [];
    let elapsed = 0;
    for (let date = first; !last.isBefore(date); date = date.addDays(1)) {
      const working = calendar.isWorkingDay(date);
      if (working && !date.isBefore(period.start) && !period.end.isBefore(date)) elapsed += 1;
      days.push({ date, working, elapsed });
    }
    const total = calendar.countWorkingDays(period.start, period.end);
    const today = completedAt === null ? lastRemainingDay : null;
    return new BurndownPeriod(
      calendar,
      startedAt,
      completedAt,
      days,
      period,
      total,
      startDay,
      lastRemainingDay,
      today,
    );
  }

  /** The records that count for the remaining work at the start of the sprint. */
  atStart(): BurndownCutoff {
    return (at) => at <= this.startedAt;
  }

  /** The records that count for the remaining work at the end of the day. */
  atEndOf(day: CalendarDate): BurndownCutoff {
    if (day.equals(this.lastRemainingDay)) {
      const completedAt = this.completedAt;
      // Today has no end yet, so it shows every record.
      return completedAt === null ? () => true : (at) => at <= completedAt;
    }
    return (at) => !day.isBefore(this.dayOf(at));
  }

  /** @returns the calendar day of the moment in the time zone of the organization */
  dayOf(moment: Date): CalendarDate {
    let day = this.recordDays.get(moment.getTime());
    if (!day) {
      day = this.calendar.dayOf(moment);
      this.recordDays.set(moment.getTime(), day);
    }
    return day;
  }

  /** @returns every day of the chart with the ideal remaining work, starting from `committed` */
  idealLine(committed: number): BurndownIdealDay[] {
    return this.days.map(({ date, working, elapsed }) => ({
      date,
      working,
      ideal: this.idealAt(date, elapsed, committed),
    }));
  }

  private idealAt(date: CalendarDate, elapsed: number, committed: number): number {
    if (!date.isBefore(this.sprint.end)) return 0;
    // A sprint without working days has no steps, so the line waits for the last day.
    if (this.total === 0) return committed;
    // Multiply before the division, so that exact values such as 18 stay exact.
    return (committed * (this.total - elapsed)) / this.total;
  }
}
