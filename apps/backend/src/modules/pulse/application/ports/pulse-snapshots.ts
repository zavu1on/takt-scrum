import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import type { PulseSnapshot } from '../../domain/pulse-snapshot.js';

/** The daily snapshots of the Pulse: at most one per sprint and day. */
export abstract class PulseSnapshots {
  /**
   * Saves the snapshot. It does nothing when the sprint already has a snapshot of that day, even
   * when two calls run at the same time.
   */
  abstract add(snapshot: PulseSnapshot): Promise<void>;

  /** @returns those of the listed sprints that have a snapshot of the day */
  abstract sprintsWithSnapshot(sprintIds: readonly string[], date: CalendarDate): Promise<string[]>;

  /** @returns the snapshots of the sprint from the earliest day */
  abstract listBySprint(sprintId: string): Promise<PulseSnapshot[]>;
}
