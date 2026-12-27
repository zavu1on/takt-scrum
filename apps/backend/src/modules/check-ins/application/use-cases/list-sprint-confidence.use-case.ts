import { Injectable } from '@nestjs/common';
import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { type AuthoredConfidenceReport, CheckInRepository } from '../ports/check-in.repository.js';

export interface ListSprintConfidenceCommand {
  sprintId: string;
  /** The first day of the window, included. */
  from: CalendarDate;
  /** The last day of the window, included. */
  to: CalendarDate;
}

/**
 * Lists who reported which confidence in a sprint on the days of a window, without the texts.
 * It checks neither the sprint nor the rights, so the caller does that.
 */
@Injectable()
export class ListSprintConfidenceUseCase {
  constructor(private readonly checkIns: CheckInRepository) {}

  execute(command: ListSprintConfidenceCommand): Promise<AuthoredConfidenceReport[]> {
    return this.checkIns.reportsBetween(command.sprintId, command.from, command.to);
  }
}
