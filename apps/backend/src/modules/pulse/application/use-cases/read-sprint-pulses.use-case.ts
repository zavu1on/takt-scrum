import { Injectable } from '@nestjs/common';
import { PulseConfig } from '../../domain/pulse-config.js';
import { type PulseZones, zoneOf } from '../../domain/sprint-pulse.js';
import { Clock } from '../ports/clock.js';
import { OrganizationCalendar } from '../ports/organization-calendar.js';
import { PulseSprints } from '../ports/pulse-sprints.js';
import { SavedPulses } from '../ports/saved-pulses.js';
import { SprintPulseRecorder } from '../sprint-pulse-recorder.js';

export interface ReadSprintPulsesCommand {
  organizationId: string;
  sprints: readonly { sprintId: string; projectId: string; projectKey: string }[];
}

export interface SprintPulseSummary {
  score: number;
  zone: PulseZones;
}

/**
 * Gives the Pulse of several sprints of one organization: the saved one while it is fresh, and a
 * new one that it saves otherwise. It does not check who asks, so the caller passes only sprints
 * that the reader may see.
 */
@Injectable()
export class ReadSprintPulsesUseCase {
  constructor(
    private readonly sprints: PulseSprints,
    private readonly savedPulses: SavedPulses,
    private readonly recorder: SprintPulseRecorder,
    private readonly calendars: OrganizationCalendar,
    private readonly clock: Clock,
    private readonly config: PulseConfig,
  ) {}

  /** @returns the Pulse by sprint id; a sprint that is not active is left out */
  async execute(command: ReadSprintPulsesCommand): Promise<Map<string, SprintPulseSummary>> {
    const { organizationId } = command;
    const calendar = (await this.calendars.ofAll([organizationId])).get(organizationId);
    // A deleted organization has no calendar and no active sprints to show.
    if (calendar === undefined) return new Map();
    const today = calendar.dayOf(this.clock.now());
    // One read for all sprints: most of them need nothing else.
    const saved = await this.savedPulses.find(command.sprints.map(({ sprintId }) => sprintId));
    const read = await Promise.all(
      command.sprints.map(async ({ sprintId, projectId, projectKey }) => {
        const sprint = await this.sprints.find(projectId, sprintId);
        if (sprint === null || !sprint.isActive) return [];
        const found = saved.get(sprintId);
        const pulse = found?.isFresh(today, this.config)
          ? found
          : await this.recorder.record({
              organizationId,
              projectId,
              projectKey,
              sprint,
              calendar,
              today,
            });
        if (pulse === null) return [];
        const { score } = pulse.calculation;
        return [[sprintId, { score, zone: zoneOf(score, this.config) }] as const];
      }),
    );
    return new Map(read.flat());
  }
}
