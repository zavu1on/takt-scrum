import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { PulseCheckIns } from '../application/ports/pulse-check-ins.js';
import type { ConfidenceReport } from '../domain/confidence-component.js';

export class InMemoryPulseCheckIns extends PulseCheckIns {
  private readonly sent: (ConfidenceReport & { sprintId: string })[] = [];

  add(sprintId: string, report: ConfidenceReport): void {
    this.sent.push({ ...report, sprintId });
  }

  async reports(
    sprintId: string,
    from: CalendarDate,
    to: CalendarDate,
  ): Promise<ConfidenceReport[]> {
    return this.sent
      .filter((r) => r.sprintId === sprintId && !r.date.isBefore(from) && !to.isBefore(r.date))
      .map(({ userId, date, level }) => ({ userId, date, level }));
  }
}
