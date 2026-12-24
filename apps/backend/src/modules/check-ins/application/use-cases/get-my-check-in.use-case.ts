import { Injectable } from '@nestjs/common';
import { CheckIn } from '../../domain/check-in.js';
import { CheckInSprintNotFoundError } from '../../domain/check-ins.errors.js';
import { CheckInIssues, type LinkedIssueRef } from '../ports/check-in-issues.js';
import { CheckInSprints } from '../ports/check-in-sprints.js';
import { CheckInRepository } from '../ports/check-in.repository.js';
import { Clock } from '../ports/clock.js';
import { OrganizationCalendar } from '../ports/organization-calendar.js';

export interface GetMyCheckInCommand {
  organizationId: string;
  membershipId: string;
  projectId: string;
  projectKey: string;
  sprintId: string;
  userId: string;
}

export interface MyCheckIn {
  /** True when the user can send a check-in to the sprint now. */
  canCheckIn: boolean;
  /** The check-in of today, or null. */
  checkIn: CheckIn | null;
  /** The linked issues of the check-in that still exist; empty without a check-in. */
  linkedIssues: LinkedIssueRef[];
}

/** Reads the check-in of the user for today in a sprint. The caller checks the permission. */
@Injectable()
export class GetMyCheckInUseCase {
  constructor(
    private readonly checkIns: CheckInRepository,
    private readonly sprints: CheckInSprints,
    private readonly calendars: OrganizationCalendar,
    private readonly clock: Clock,
    private readonly issues: CheckInIssues,
  ) {}

  /** @throws CheckInSprintNotFoundError when the project has no such sprint */
  async execute(command: GetMyCheckInCommand): Promise<MyCheckIn> {
    const sprint = await this.sprints.find(command.projectId, command.sprintId);
    if (sprint === null) {
      throw new CheckInSprintNotFoundError(`Sprint not found: ${command.sprintId}`);
    }
    const calendar = await this.calendars.of(command.organizationId, command.membershipId);
    const now = this.clock.now();
    const checkIn = await this.checkIns.find(sprint.id, command.userId, calendar.dayOf(now));
    const linkedIssues = await this.issues.refs({
      organizationId: command.organizationId,
      projectKey: command.projectKey,
      issueIds: checkIn?.linkedIssues.ids ?? [],
    });
    return {
      canCheckIn: checkIn === null && CheckIn.isOpen(sprint, calendar, now),
      checkIn,
      linkedIssues,
    };
  }
}
