import { Injectable } from '@nestjs/common';
import type { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { newId } from '../../../../shared/domain/id.js';
import { PulseConfig } from '../../domain/pulse-config.js';
import { PulseSnapshot } from '../../domain/pulse-snapshot.js';
import { Clock } from '../ports/clock.js';
import { OrganizationCalendar } from '../ports/organization-calendar.js';
import { PulseProjects } from '../ports/pulse-projects.js';
import { PulseSnapshots } from '../ports/pulse-snapshots.js';
import { PulseSprints } from '../ports/pulse-sprints.js';
import { SprintPulseMeter } from '../sprint-pulse-meter.js';

export interface TakePulseSnapshotsResult {
  /** The sprints that got a snapshot in this run. */
  taken: string[];
  /** The sprints whose snapshot failed. The caller logs them, and the next run tries again. */
  failures: { sprintId: string; error: unknown }[];
}

/** Takes the daily snapshots of the Pulse of all active sprints that are due now. */
@Injectable()
export class TakePulseSnapshotsUseCase {
  constructor(
    private readonly sprints: PulseSprints,
    private readonly projects: PulseProjects,
    private readonly calendars: OrganizationCalendar,
    private readonly snapshots: PulseSnapshots,
    private readonly meter: SprintPulseMeter,
    private readonly clock: Clock,
    private readonly config: PulseConfig,
  ) {}

  async execute(): Promise<TakePulseSnapshotsResult> {
    const now = this.clock.now();
    const active = await this.sprints.listActive();
    const keys = await this.projects.keys(active.map((sprint) => sprint.projectId));
    const calendars = await this.calendars.ofAll([...new Set(active.map((s) => s.organizationId))]);
    const due = active.flatMap((sprint) => {
      const projectKey = keys.get(sprint.projectId);
      const calendar = calendars.get(sprint.organizationId);
      if (projectKey === undefined || calendar === undefined) return [];
      if (!PulseSnapshot.isDue(calendar, now, this.config)) return [];
      return [{ sprint, projectKey, calendar, today: calendar.dayOf(now) }];
    });

    const result: TakePulseSnapshotsResult = { taken: [], failures: [] };
    const done = await this.alreadyTaken(due);
    for (const { sprint, projectKey, calendar, today } of due) {
      if (done.has(sprint.id)) continue;
      try {
        const { organizationId, projectId } = sprint;
        const pulse = await this.meter.measure({
          organizationId,
          projectId,
          projectKey,
          sprint,
          calendar,
          today,
        });
        // A completion moves the open issues out and changes the status in one transaction. So a
        // sprint that is still active after the measurement was measured before any completion.
        const current = await this.sprints.find(projectId, sprint.id);
        if (!current?.isActive) continue;
        await this.snapshots.add(
          PulseSnapshot.take({
            id: newId(),
            organizationId,
            sprintId: sprint.id,
            date: today,
            createdAt: now,
            pulse,
          }),
        );
        result.taken.push(sprint.id);
      } catch (error) {
        result.failures.push({ sprintId: sprint.id, error });
      }
    }
    return result;
  }

  /** @returns the ids of the sprints that already have the snapshot of their own today */
  private async alreadyTaken(
    due: readonly { sprint: { id: string }; today: CalendarDate }[],
  ): Promise<Set<string>> {
    // Organizations are in different zones, but all their "today" fit in at most three days.
    const days = new Map<string, { date: CalendarDate; sprintIds: string[] }>();
    for (const { sprint, today } of due) {
      const day = days.get(today.toString()) ?? { date: today, sprintIds: [] };
      day.sprintIds.push(sprint.id);
      days.set(today.toString(), day);
    }
    const taken = await Promise.all(
      [...days.values()].map(({ sprintIds, date }) =>
        this.snapshots.sprintsWithSnapshot(sprintIds, date),
      ),
    );
    return new Set(taken.flat());
  }
}
