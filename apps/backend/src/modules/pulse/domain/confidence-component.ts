import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { ConfidenceWindow } from './confidence-window.js';
import type { PulseConfig } from './pulse-config.js';
import { PulseComponent, PulseComponentKinds } from './pulse-component.js';

/** The confidence, from 1 to 5, that one person reported on one day. */
export interface ConfidenceReport {
  userId: string;
  date: CalendarDate;
  level: number;
}

export interface ConfidenceInput {
  reports: readonly ConfidenceReport[];
  /** The members of the project who may check in. */
  participantIds: readonly string[];
  calendar: WorkingCalendar;
  today: CalendarDate;
}

/** How confident the team is and how many of it say so. */
export class ConfidenceComponent extends PulseComponent {
  readonly kind = PulseComponentKinds.Confidence;

  private constructor(
    weight: number,
    value: number | null,
    readonly averageConfidence: number | null,
    readonly participation: number | null,
  ) {
    super(weight, value);
  }

  static of(input: ConfidenceInput, config: PulseConfig): ConfidenceComponent {
    const { participantIds, calendar, today } = input;
    const window = ConfidenceWindow.of(calendar, today, config.confidenceWindowDays);
    const reports = input.reports.filter((report) => window.contains(report.date));
    if (reports.length === 0) {
      return new ConfidenceComponent(config.confidenceWeight, null, null, null);
    }
    const average = reports.reduce((sum, report) => sum + report.level, 0) / reports.length;
    const authors = new Set(reports.map((report) => report.userId));
    const participation = authors.size / new Set([...participantIds, ...authors]).size;
    // The levels go from 1 to 5.
    const value =
      config.confidenceLevelShare * ((average - 1) / 4) +
      (1 - config.confidenceLevelShare) * participation;
    return new ConfidenceComponent(config.confidenceWeight, value, average, participation);
  }
}
