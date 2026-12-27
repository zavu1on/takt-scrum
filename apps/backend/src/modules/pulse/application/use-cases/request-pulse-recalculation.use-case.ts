import { Injectable } from '@nestjs/common';
import { Clock } from '../ports/clock.js';
import { OrganizationCalendar } from '../ports/organization-calendar.js';
import { PulseRecalculationQueue } from '../ports/pulse-recalculation-queue.js';
import { PulseSprints } from '../ports/pulse-sprints.js';
import { SavedPulses } from '../ports/saved-pulses.js';

export interface RequestPulseRecalculationCommand {
  organizationId: string;
  projectId: string;
  sprintId: string;
}

/**
 * Records that something has changed the Pulse of a sprint, so the next read measures it again,
 * and queues a recalculation for a sprint that nobody reads. Call it after the change is committed.
 */
@Injectable()
export class RequestPulseRecalculationUseCase {
  constructor(
    private readonly sprints: PulseSprints,
    private readonly savedPulses: SavedPulses,
    private readonly queue: PulseRecalculationQueue,
    private readonly calendars: OrganizationCalendar,
    private readonly clock: Clock,
  ) {}

  /** Does nothing for a sprint that is not active. */
  async execute({ organizationId, projectId, sprintId }: RequestPulseRecalculationCommand) {
    const sprint = await this.sprints.find(projectId, sprintId);
    if (!sprint?.isActive) return;
    // Before the queue: when it fails, the next read must still measure again.
    await this.savedPulses.markChanged(organizationId, sprintId);
    const calendar = (await this.calendars.ofAll([organizationId])).get(organizationId);
    // A deleted organization has no calendar.
    if (calendar === undefined) return;
    const day = calendar.dayOf(this.clock.now());
    await this.queue.enqueue({ organizationId, projectId, sprintId, day });
  }
}
