import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import type { PulseConfig } from './pulse-config.js';
import type { PulseReason } from './pulse-reason.js';
import type { PulseShare, SprintPulse } from './sprint-pulse.js';

export interface PulseSnapshotState {
  id: string;
  organizationId: string;
  sprintId: string;
  /** The day in the time zone of the organization. */
  date: CalendarDate;
  /** From 0 to 100. */
  score: number;
  components: readonly PulseShare[];
  reasons: readonly PulseReason[];
  createdAt: Date;
}

export type PulseSnapshotTaking = Pick<
  PulseSnapshotState,
  'id' | 'organizationId' | 'sprintId' | 'date' | 'createdAt'
> & { pulse: Pick<SprintPulse, 'score' | 'breakdown' | 'reasons'> };

/** The Pulse of a sprint as it was on one day. It never changes. */
export class PulseSnapshot {
  private constructor(
    readonly id: string,
    readonly organizationId: string,
    readonly sprintId: string,
    readonly date: CalendarDate,
    readonly score: number,
    readonly components: readonly PulseShare[],
    readonly reasons: readonly PulseReason[],
    readonly createdAt: Date,
  ) {}

  /**
   * @returns whether the snapshot of today may be taken at `now`: today is a working day of the
   * organization and its clock has reached the snapshot hour
   */
  static isDue(calendar: WorkingCalendar, now: Date, config: PulseConfig): boolean {
    return (
      calendar.isWorkingDay(calendar.dayOf(now)) && calendar.hourOf(now) >= config.snapshotHour
    );
  }

  /** Keeps the Pulse of this moment as the snapshot of the day. */
  static take({ pulse, ...taking }: PulseSnapshotTaking): PulseSnapshot {
    return PulseSnapshot.restore({
      ...taking,
      score: pulse.score,
      components: pulse.breakdown,
      reasons: pulse.reasons,
    });
  }

  static restore(state: PulseSnapshotState): PulseSnapshot {
    return new PulseSnapshot(
      state.id,
      state.organizationId,
      state.sprintId,
      state.date,
      state.score,
      state.components,
      state.reasons,
      state.createdAt,
    );
  }
}
