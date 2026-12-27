import { Injectable } from '@nestjs/common';
import { CheckIn } from '../../domain/check-in.js';
import { type CheckInActor, CheckInProjects } from '../ports/check-in-projects.js';
import { CheckInSprints } from '../ports/check-in-sprints.js';
import { CheckInRepository } from '../ports/check-in.repository.js';
import { Clock } from '../ports/clock.js';
import { OrganizationCalendar } from '../ports/organization-calendar.js';

export interface ListTodayCheckInsCommand extends CheckInActor {
  userId: string;
}

/** Today's check-in of the user in one sprint: already sent, or still possible to send. */
export interface TodayCheckIn {
  sprintId: string;
  state: 'available' | 'sent';
}

/**
 * Reads the check-in state of the user in the active sprints of the organization, only where the
 * user may check in. The entries follow the order of the project list.
 */
@Injectable()
export class ListTodayCheckInsUseCase {
  constructor(
    private readonly checkIns: CheckInRepository,
    private readonly projects: CheckInProjects,
    private readonly sprints: CheckInSprints,
    private readonly calendars: OrganizationCalendar,
    private readonly clock: Clock,
  ) {}

  async execute(command: ListTodayCheckInsCommand): Promise<TodayCheckIn[]> {
    const projects = await this.projects.listVisible(command);
    const active = await this.sprints.listActive(projects.map((project) => project.id));
    const calendar = await this.calendars.of(command.organizationId, command.membershipId);
    const now = this.clock.now();
    const today = calendar.dayOf(now);
    const entries = await Promise.all(
      projects.map(async (project): Promise<TodayCheckIn | null> => {
        // A project has at most one active sprint.
        const sprint = active.find((candidate) => candidate.projectId === project.id);
        if (sprint === undefined || !(await this.projects.canCheckIn(command, project.key))) {
          return null;
        }
        const sent = await this.checkIns.find(sprint.id, command.userId, today);
        if (sent !== null) return { sprintId: sprint.id, state: 'sent' };
        return CheckIn.isOpen(sprint, calendar, now)
          ? { sprintId: sprint.id, state: 'available' }
          : null;
      }),
    );
    return entries.filter((entry) => entry !== null);
  }
}
