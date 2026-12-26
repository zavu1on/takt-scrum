import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';

/** A recalculation of the Pulse of one sprint in the background. */
export interface PulseRecalculation {
  organizationId: string;
  projectId: string;
  sprintId: string;
  /** The day of the organization at the request. The job does not see the time of the request. */
  day: CalendarDate;
}

export abstract class PulseRecalculationQueue {
  /** A recalculation that is still waiting covers the later ones of its sprint and day. */
  abstract enqueue(recalculation: PulseRecalculation): Promise<void>;
}
