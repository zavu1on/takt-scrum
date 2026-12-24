import { Injectable } from '@nestjs/common';
import { CheckInSprintNotFoundError } from '../../domain/check-ins.errors.js';
import { CheckInSprints } from '../ports/check-in-sprints.js';
import { Clock } from '../ports/clock.js';
import { type MovedIssue, MovedIssues } from '../ports/moved-issues.js';
import { OrganizationCalendar } from '../ports/organization-calendar.js';

export interface GetCheckInDraftCommand {
  organizationId: string;
  membershipId: string;
  projectId: string;
  projectKey: string;
  sprintId: string;
  userId: string;
}

/** Reads what prefills the form of a check-in. The caller checks the permission. */
@Injectable()
export class GetCheckInDraftUseCase {
  constructor(
    private readonly sprints: CheckInSprints,
    private readonly calendars: OrganizationCalendar,
    private readonly issues: MovedIssues,
    private readonly clock: Clock,
  ) {}

  /**
   * @returns the issues the user moved on the previous working day
   * @throws CheckInSprintNotFoundError when the project has no such sprint
   */
  async execute(command: GetCheckInDraftCommand): Promise<MovedIssue[]> {
    const sprint = await this.sprints.find(command.projectId, command.sprintId);
    if (sprint === null) {
      throw new CheckInSprintNotFoundError(`Sprint not found: ${command.sprintId}`);
    }
    const calendar = await this.calendars.of(command.organizationId, command.membershipId);
    const today = calendar.dayOf(this.clock.now());
    return this.issues.movedOn({
      projectId: command.projectId,
      projectKey: command.projectKey,
      userId: command.userId,
      calendar,
      day: calendar.previousWorkingDay(today),
    });
  }
}
