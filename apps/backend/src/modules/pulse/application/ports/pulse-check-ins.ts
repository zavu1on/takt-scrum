import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import type { ConfidenceReport } from '../../domain/confidence-component.js';

/** Check-ins of the check-ins context. */
export abstract class PulseCheckIns {
  /** @returns who reported which confidence on the days from `from` to `to`, both included */
  abstract reports(
    sprintId: string,
    from: CalendarDate,
    to: CalendarDate,
  ): Promise<ConfidenceReport[]>;
}
