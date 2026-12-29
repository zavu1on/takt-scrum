import { Injectable } from '@nestjs/common';
import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import type { WorkingCalendar } from '../../../../shared/domain/working-calendar.js';
import { PulseCardiogram } from '../../domain/pulse-cardiogram.js';
import { PulseConfig } from '../../domain/pulse-config.js';
import type { PulseZones } from '../../domain/sprint-pulse.js';
import { PulseSnapshots } from '../ports/pulse-snapshots.js';

export interface GetCompletedSprintCardiogramCommand {
  sprintId: string;
  /** The first and the last day of the sprint, both included. */
  period: { start: CalendarDate; end: CalendarDate };
  startedAt: Date;
  completedAt: Date;
  /** The Pulse saved at the completion, or null for a sprint completed without one. */
  final: { score: number; zone: PulseZones } | null;
  calendar: WorkingCalendar;
}

/**
 * Builds the Pulse graph of a completed sprint from its daily snapshots. It checks neither the
 * sprint nor the rights, so the caller does that.
 */
@Injectable()
export class GetCompletedSprintCardiogramUseCase {
  constructor(
    private readonly snapshots: PulseSnapshots,
    private readonly config: PulseConfig,
  ) {}

  async execute(command: GetCompletedSprintCardiogramCommand): Promise<PulseCardiogram | null> {
    const { sprintId, period, startedAt, completedAt, final, calendar } = command;
    return PulseCardiogram.ofCompleted({
      period,
      startedOn: calendar.dayOf(startedAt),
      completedOn: calendar.dayOf(completedAt),
      calendar,
      snapshots: await this.snapshots.listBySprint(sprintId),
      final,
      config: this.config,
    });
  }
}
