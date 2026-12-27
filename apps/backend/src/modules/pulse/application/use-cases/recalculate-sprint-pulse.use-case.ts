import { Injectable } from '@nestjs/common';
import { OrganizationCalendar } from '../ports/organization-calendar.js';
import type { PulseRecalculation } from '../ports/pulse-recalculation-queue.js';
import { PulseProjects } from '../ports/pulse-projects.js';
import { PulseSprints } from '../ports/pulse-sprints.js';
import { SprintPulseRecorder } from '../sprint-pulse-recorder.js';

/**
 * The background recalculation: measures the Pulse of a sprint for the day of the request and saves
 * it. Nobody reads it here.
 */
@Injectable()
export class RecalculateSprintPulseUseCase {
  constructor(
    private readonly sprints: PulseSprints,
    private readonly projects: PulseProjects,
    private readonly calendars: OrganizationCalendar,
    private readonly recorder: SprintPulseRecorder,
  ) {}

  /** Does nothing when the sprint is not active any more or its project is archived. */
  async execute({ organizationId, projectId, sprintId, day }: PulseRecalculation): Promise<void> {
    const sprint = await this.sprints.find(projectId, sprintId);
    if (!sprint?.isActive) return;
    const projectKey = (await this.projects.keys([projectId])).get(projectId);
    const calendar = (await this.calendars.ofAll([organizationId])).get(organizationId);
    if (projectKey === undefined || calendar === undefined) return;
    await this.recorder.record({
      organizationId,
      projectId,
      projectKey,
      sprint,
      calendar,
      today: day,
    });
  }
}
