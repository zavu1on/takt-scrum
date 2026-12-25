import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { PulseSnapshots } from '../application/ports/pulse-snapshots.js';
import type { PulseSnapshot } from '../domain/pulse-snapshot.js';

export class InMemoryPulseSnapshots extends PulseSnapshots {
  private readonly snapshots: PulseSnapshot[] = [];

  async add(snapshot: PulseSnapshot): Promise<void> {
    const taken = this.snapshots.some(
      ({ sprintId, date }) => sprintId === snapshot.sprintId && date.equals(snapshot.date),
    );
    if (!taken) this.snapshots.push(snapshot);
  }

  async sprintsWithSnapshot(sprintIds: readonly string[], date: CalendarDate): Promise<string[]> {
    return this.snapshots
      .filter((snapshot) => sprintIds.includes(snapshot.sprintId) && snapshot.date.equals(date))
      .map(({ sprintId }) => sprintId);
  }

  async listBySprint(sprintId: string): Promise<PulseSnapshot[]> {
    return this.snapshots
      .filter((snapshot) => snapshot.sprintId === sprintId)
      .toSorted((first, second) => (first.date.isBefore(second.date) ? -1 : 1));
  }
}
