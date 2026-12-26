import { Injectable } from '@nestjs/common';
import type { SprintPulse } from '../../domain/sprint-pulse.js';
import { Clock } from '../ports/clock.js';
import { OrganizationCalendar } from '../ports/organization-calendar.js';
import { PulseSprints } from '../ports/pulse-sprints.js';
import { SprintPulseMeter } from '../sprint-pulse-meter.js';

export interface MeasureSprintPulsesCommand {
  organizationId: string;
  sprints: readonly { sprintId: string; projectId: string; projectKey: string }[];
}

/**
 * Measures the Pulse of several sprints of one organization at this moment. It stores nothing and
 * does not check who asks, so the caller passes only sprints that the reader may see.
 */
@Injectable()
export class MeasureSprintPulsesUseCase {
  constructor(
    private readonly sprints: PulseSprints,
    private readonly meter: SprintPulseMeter,
    private readonly calendars: OrganizationCalendar,
    private readonly clock: Clock,
  ) {}

  /** @returns the Pulse by sprint id; a sprint that is not active is left out */
  async execute(command: MeasureSprintPulsesCommand): Promise<Map<string, SprintPulse>> {
    const { organizationId } = command;
    const calendar = (await this.calendars.ofAll([organizationId])).get(organizationId);
    // A deleted organization has no calendar and no active sprints to show.
    if (calendar === undefined) return new Map();
    const today = calendar.dayOf(this.clock.now());
    const measured = await Promise.all(
      command.sprints.map(async ({ sprintId, projectId, projectKey }) => {
        const sprint = await this.sprints.find(projectId, sprintId);
        if (sprint === null || !sprint.isActive) return [];
        const pulse = await this.meter.measure({
          organizationId,
          projectId,
          projectKey,
          sprint,
          calendar,
          today,
        });
        return [[sprintId, pulse] as const];
      }),
    );
    return new Map(measured.flat());
  }
}
