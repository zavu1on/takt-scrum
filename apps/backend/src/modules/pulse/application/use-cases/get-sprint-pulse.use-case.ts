import { Injectable } from '@nestjs/common';
import { PulseCardiogram } from '../../domain/pulse-cardiogram.js';
import { PulseConfig } from '../../domain/pulse-config.js';
import { PulseSprintNotActiveError, PulseSprintNotFoundError } from '../../domain/pulse.errors.js';
import type { SprintPulse } from '../../domain/sprint-pulse.js';
import { Clock } from '../ports/clock.js';
import { OrganizationCalendar } from '../ports/organization-calendar.js';
import { PulseSnapshots } from '../ports/pulse-snapshots.js';
import { PulseSprints } from '../ports/pulse-sprints.js';
import { SprintPulseMeter } from '../sprint-pulse-meter.js';

export interface GetSprintPulseCommand {
  organizationId: string;
  membershipId: string;
  projectId: string;
  projectKey: string;
  sprintId: string;
}

export interface SprintPulseResult {
  pulse: SprintPulse;
  cardiogram: PulseCardiogram;
}

/**
 * Measures the Pulse of a sprint of a project at this moment and puts it into the history of the
 * sprint. The caller checks the permission.
 * The reads take no locks, so a change between them is seen by the next call.
 */
@Injectable()
export class GetSprintPulseUseCase {
  constructor(
    private readonly sprints: PulseSprints,
    private readonly meter: SprintPulseMeter,
    private readonly calendars: OrganizationCalendar,
    private readonly snapshots: PulseSnapshots,
    private readonly clock: Clock,
    private readonly config: PulseConfig,
  ) {}

  /**
   * @throws PulseSprintNotFoundError when the project has no such sprint
   * @throws PulseSprintNotActiveError when the sprint is not active
   */
  async execute(command: GetSprintPulseCommand): Promise<SprintPulseResult> {
    const { organizationId, membershipId, projectId, projectKey, sprintId } = command;
    const sprint = await this.sprints.find(projectId, sprintId);
    if (sprint === null) throw new PulseSprintNotFoundError(`Sprint not found: ${sprintId}`);
    if (!sprint.isActive) throw new PulseSprintNotActiveError('Only an active sprint has a Pulse');
    const calendar = await this.calendars.of(organizationId, membershipId);
    const today = calendar.dayOf(this.clock.now());
    const pulse = await this.meter.measure({
      organizationId,
      projectId,
      projectKey,
      sprint,
      calendar,
      today,
    });
    const cardiogram = PulseCardiogram.of({
      period: sprint.period,
      // An active sprint always has the time of its start; the type does not know it.
      startedOn: sprint.startedAt === null ? today : calendar.dayOf(sprint.startedAt),
      calendar,
      today,
      snapshots: await this.snapshots.listBySprint(sprintId),
      score: pulse.score,
      config: this.config,
    });
    return { pulse, cardiogram };
  }
}
