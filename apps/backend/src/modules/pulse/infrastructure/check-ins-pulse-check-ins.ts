import { Injectable } from '@nestjs/common';
import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { ListSprintConfidenceUseCase } from '../../check-ins/application/use-cases/list-sprint-confidence.use-case.js';
import { PulseCheckIns } from '../application/ports/pulse-check-ins.js';
import type { ConfidenceReport } from '../domain/confidence-component.js';

/** Reads the confidence of the check-ins through the check-ins context. */
@Injectable()
export class CheckInsPulseCheckIns extends PulseCheckIns {
  constructor(private readonly listConfidence: ListSprintConfidenceUseCase) {
    super();
  }

  async reports(
    sprintId: string,
    from: CalendarDate,
    to: CalendarDate,
  ): Promise<ConfidenceReport[]> {
    const reports = await this.listConfidence.execute({ sprintId, from, to });
    return reports.map(({ userId, date, confidence }) => ({
      userId,
      date,
      level: confidence.level,
    }));
  }
}
