import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { AverageConfidence } from './average-confidence.js';
import type { Confidence } from './confidence.js';

/** The confidence that one check-in reports on its day. */
export interface ConfidenceReport {
  date: CalendarDate;
  confidence: Confidence;
}

export interface ConfidenceTrendDay {
  date: CalendarDate;
  averageConfidence: number | null;
}

export interface ConfidenceTrendInput {
  reports: readonly ConfidenceReport[];
  calendar: WorkingCalendar;
  today: CalendarDate;
}

export type CompletedConfidenceTrendInput = Omit<ConfidenceTrendInput, 'today'> & {
  /** The day of the organization on which the sprint was completed. */
  completedOn: CalendarDate;
};

/** The average confidence of a sprint day by day. */
export class ConfidenceTrend {
  static of({ reports, calendar, today }: ConfidenceTrendInput): ConfidenceTrendDay[] {
    const days: ConfidenceTrendDay[] = [];
    if (reports[0] === undefined) return days;
    const first = reports.reduce(
      (earliest, { date }) => (date.isBefore(earliest) ? date : earliest),
      reports[0].date,
    );
    for (let date = first; !today.isBefore(date); date = date.addDays(1)) {
      const levels = reports.filter((report) => report.date.equals(date)).map((r) => r.confidence);
      // A day with check-ins stays when the organization no longer works on its weekday.
      if (levels.length === 0 && !calendar.isWorkingDay(date)) continue;
      days.push({ date, averageConfidence: AverageConfidence.of(levels) });
    }
    return days;
  }

  /**
   * The trend of a completed sprint: the completion day takes the place of today. A later check-in
   * (after a move to a western time zone) ends the trend, because no later day will show it.
   */
  static ofCompleted({
    reports,
    calendar,
    completedOn,
  }: CompletedConfidenceTrendInput): ConfidenceTrendDay[] {
    const last = reports.reduce(
      (latest, { date }) => (latest.isBefore(date) ? date : latest),
      completedOn,
    );
    return ConfidenceTrend.of({ reports, calendar, today: last });
  }
}
