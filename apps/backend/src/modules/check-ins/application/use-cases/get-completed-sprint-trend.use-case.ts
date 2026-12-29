import { Injectable } from '@nestjs/common';
import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../../shared/domain/working-calendar.js';
import { ConfidenceTrend, type ConfidenceTrendDay } from '../../domain/confidence-trend.js';
import { CheckInRepository } from '../ports/check-in.repository.js';

export interface GetCompletedSprintTrendCommand {
  sprintId: string;
  /** The day of the organization on which the sprint was completed. */
  completedOn: CalendarDate;
  calendar: WorkingCalendar;
}

/**
 * Gives the confidence trend of a completed sprint. It checks neither the sprint nor the rights,
 * so the caller does that.
 */
@Injectable()
export class GetCompletedSprintTrendUseCase {
  constructor(private readonly checkIns: CheckInRepository) {}

  async execute(command: GetCompletedSprintTrendCommand): Promise<ConfidenceTrendDay[]> {
    const { sprintId, completedOn, calendar } = command;
    const reports = await this.checkIns.confidenceByDay(sprintId);
    return ConfidenceTrend.ofCompleted({ reports, calendar, completedOn });
  }
}
