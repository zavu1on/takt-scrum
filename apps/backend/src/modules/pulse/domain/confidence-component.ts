import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { ConfidenceWindow } from './confidence-window.js';
import type { PulseConfig } from './pulse-config.js';
import { PulseComponent, PulseComponentKinds, withoutNoise } from './pulse-component.js';
import { ConfidenceReason, ParticipationReason } from './pulse-reason.js';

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

/** What the check-ins of the window have said. */
interface ConfidenceFacts {
  average: number;
  authors: number;
  participants: number;
  days: number;
  /** How much the level and the participation each take from the value. */
  levelLoss: number;
  participationLoss: number;
}

/** How confident the team is and how many of it say so. */
export class ConfidenceComponent extends PulseComponent {
  readonly kind = PulseComponentKinds.Confidence;

  private constructor(
    weight: number,
    value: number | null,
    private readonly facts: ConfidenceFacts | null,
  ) {
    super(weight, value);
  }

  get averageConfidence(): number | null {
    return this.facts?.average ?? null;
  }

  get participation(): number | null {
    return this.facts === null ? null : this.facts.authors / this.facts.participants;
  }

  static of(input: ConfidenceInput, config: PulseConfig): ConfidenceComponent {
    const { participantIds, calendar, today } = input;
    const window = ConfidenceWindow.of(calendar, today, config.confidenceWindowDays);
    const reports = input.reports.filter((report) => window.contains(report.date));
    if (reports.length === 0) {
      return new ConfidenceComponent(config.confidenceWeight, null, null);
    }
    const average = reports.reduce((sum, report) => sum + report.level, 0) / reports.length;
    const authorIds = new Set(reports.map((report) => report.userId));
    const authors = authorIds.size;
    const participants = new Set([...participantIds, ...authorIds]).size;
    // The levels go from 1 to 5.
    const level = (average - 1) / 4;
    const participation = authors / participants;
    const levelShare = config.confidenceLevelShare;
    const value = levelShare * level + (1 - levelShare) * participation;
    return new ConfidenceComponent(config.confidenceWeight, value, {
      average,
      authors,
      participants,
      days: config.confidenceWindowDays,
      levelLoss: withoutNoise(levelShare * (1 - level)),
      participationLoss: withoutNoise((1 - levelShare) * (1 - participation)),
    });
  }

  /** Names the part that has taken more; the level wins a tie. */
  reason(): ConfidenceReason | ParticipationReason | null {
    if (this.facts === null) return null;
    const { average, authors, participants, days, levelLoss, participationLoss } = this.facts;
    if (participationLoss > levelLoss) {
      return new ParticipationReason(authors, participants, days);
    }
    return levelLoss > 0 ? new ConfidenceReason(average) : null;
  }
}
