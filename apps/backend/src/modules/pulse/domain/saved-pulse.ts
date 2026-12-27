import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import type { PulseConfig } from './pulse-config.js';
import type { PulseReason } from './pulse-reason.js';
import type { PulseShare } from './sprint-pulse.js';

/** One stored calculation of the Pulse of a sprint. */
export interface PulseCalculation {
  /** The day of the organization for which the Pulse was measured. */
  day: CalendarDate;
  /** From 0 to 100. */
  score: number;
  breakdown: readonly PulseShare[];
  reasons: readonly PulseReason[];
  /** The number that was taken before the data was read. */
  measuredNo: number;
  /** How long ago it was saved. */
  ageMinutes: number;
}

/** A saved Pulse that holds a calculation. */
export type CalculatedPulse = SavedPulse & { readonly calculation: PulseCalculation };

/** What is kept about the Pulse of a sprint: the last calculation and the last change. */
export class SavedPulse {
  constructor(
    readonly sprintId: string,
    /** The number of the last change, 0 without one. */
    readonly changedNo: number,
    /** Null when the sprint has changed but its Pulse has never been measured. */
    readonly calculation: PulseCalculation | null,
  ) {}

  /** @returns whether readers may get the calculation without measuring the sprint again */
  isFresh(today: CalendarDate, config: PulseConfig): this is CalculatedPulse {
    const { calculation } = this;
    return (
      calculation !== null &&
      calculation.day.equals(today) &&
      this.changedNo < calculation.measuredNo &&
      calculation.ageMinutes <= config.savedMaxAgeMinutes
    );
  }
}
