import { Injectable } from '@nestjs/common';
import { newId } from '../../../../shared/domain/id.js';
import { CheckInText } from '../../domain/check-in-text.js';
import { CheckIn } from '../../domain/check-in.js';
import { CheckInSprintNotFoundError } from '../../domain/check-ins.errors.js';
import { Confidence } from '../../domain/confidence.js';
import { CheckInSprints } from '../ports/check-in-sprints.js';
import { CheckInRepository } from '../ports/check-in.repository.js';
import { Clock } from '../ports/clock.js';
import { OrganizationCalendar } from '../ports/organization-calendar.js';

export interface SendCheckInCommand {
  organizationId: string;
  membershipId: string;
  projectId: string;
  sprintId: string;
  userId: string;
  doneText: string;
  planText: string;
  blockersText: string | null;
  confidence: number;
}

/** Sends the check-in of today to a sprint of a project. The caller checks the permission. */
@Injectable()
export class SendCheckInUseCase {
  constructor(
    private readonly checkIns: CheckInRepository,
    private readonly sprints: CheckInSprints,
    private readonly calendars: OrganizationCalendar,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws CheckInSprintNotFoundError when the project has no such sprint
   * @throws CheckInSprintNotActiveError when the sprint is not active
   * @throws NotWorkingDayError when today is not a working day
   * @throws CheckInAlreadySentError when the check-in of today is already sent
   */
  async execute(command: SendCheckInCommand): Promise<CheckIn> {
    const sprint = await this.sprints.find(command.projectId, command.sprintId);
    if (sprint === null) {
      throw new CheckInSprintNotFoundError(`Sprint not found: ${command.sprintId}`);
    }
    const checkIn = CheckIn.send({
      id: newId(),
      organizationId: command.organizationId,
      sprint,
      userId: command.userId,
      answers: {
        doneText: CheckInText.create(command.doneText),
        planText: CheckInText.create(command.planText),
        blockersText:
          command.blockersText === null ? null : CheckInText.create(command.blockersText),
        confidence: Confidence.of(command.confidence),
      },
      calendar: await this.calendars.of(command.organizationId, command.membershipId),
      now: this.clock.now(),
    });
    await this.checkIns.add(checkIn);
    return checkIn;
  }
}
