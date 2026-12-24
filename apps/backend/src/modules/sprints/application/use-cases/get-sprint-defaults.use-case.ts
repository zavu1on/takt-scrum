import { Injectable } from '@nestjs/common';
import { CalendarDate } from '../../../../shared/domain/calendar-date.js';
import { SprintPeriod } from '../../domain/sprint-period.js';
import { Clock } from '../ports/clock.js';
import { OrganizationTimeZone } from '../ports/organization-time-zone.js';
import { SprintNumberSequence } from '../ports/sprint-number-sequence.js';
import { SprintRepository } from '../ports/sprint.repository.js';

export interface GetSprintDefaultsCommand {
  organizationId: string;
  /** The membership of the current user: the time zone is read through it. */
  membershipId: string;
  projectId: string;
  sprintLengthDays: number;
}

export interface SprintDefaults {
  number: number;
  period: SprintPeriod;
}

/** Proposes the number and the period of the next sprint of a project. */
@Injectable()
export class GetSprintDefaultsUseCase {
  constructor(
    private readonly sprints: SprintRepository,
    private readonly sequence: SprintNumberSequence,
    private readonly timeZone: OrganizationTimeZone,
    private readonly clock: Clock,
  ) {}

  async execute(command: GetSprintDefaultsCommand): Promise<SprintDefaults> {
    const zone = await this.timeZone.of(command.organizationId, command.membershipId);
    const today = CalendarDate.todayIn(zone, this.clock.now());
    const latestEnd = await this.sprints.latestEndDate(command.projectId);
    return {
      number: await this.sequence.peek(command.projectId),
      period: SprintPeriod.following(latestEnd, today, command.sprintLengthDays),
    };
  }
}
