import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import { CheckInText } from '../../domain/check-in-text.js';
import { CheckIn } from '../../domain/check-in.js';
import { CheckInSprintNotFoundError } from '../../domain/check-ins.errors.js';
import { Confidence } from '../../domain/confidence.js';
import { LinkedIssues } from '../../domain/linked-issues.js';
import { CheckInSentHandlers } from '../check-in-sent-handlers.js';
import { CheckInIssues, type LinkedIssueRef } from '../ports/check-in-issues.js';
import { CheckInSprints } from '../ports/check-in-sprints.js';
import { CheckInRepository } from '../ports/check-in.repository.js';
import { Clock } from '../ports/clock.js';
import { OrganizationCalendar } from '../ports/organization-calendar.js';

export interface SendCheckInCommand {
  organizationId: string;
  membershipId: string;
  projectId: string;
  projectKey: string;
  sprintId: string;
  userId: string;
  doneText: string;
  planText: string;
  blockersText: string | null;
  confidence: number;
  linkedIssueIds: readonly string[];
}

/** A check-in with the current names of the issues it links to. */
export interface SentCheckIn {
  checkIn: CheckIn;
  linkedIssues: LinkedIssueRef[];
}

/**
 * Sends the check-in of today to a sprint of a project and blocks the issues it names. The caller
 * checks the permission.
 */
@Injectable()
export class SendCheckInUseCase {
  constructor(
    private readonly checkIns: CheckInRepository,
    private readonly sprints: CheckInSprints,
    private readonly calendars: OrganizationCalendar,
    private readonly clock: Clock,
    private readonly issues: CheckInIssues,
    private readonly unitOfWork: UnitOfWork,
    private readonly sentHandlers: CheckInSentHandlers,
  ) {}

  /**
   * @throws CheckInSprintNotFoundError when the project has no such sprint
   * @throws CheckInSprintNotActiveError when the sprint is not active
   * @throws NotWorkingDayError when today is not a working day
   * @throws CheckInAlreadySentError when the check-in of today is already sent
   * @throws MissingBlockersTextError when issues are named without the blockers text
   * @throws InvalidLinkedIssuesError when there are more than 10 issues, or one comes twice
   * @throws CheckInIssuesUnavailableError when a named issue cannot be blocked
   */
  async execute(command: SendCheckInCommand): Promise<SentCheckIn> {
    let checkIn: CheckIn;
    if (command.linkedIssueIds.length === 0) {
      checkIn = await this.save(command);
      await this.report(checkIn, command.projectId);
    } else {
      checkIn = await this.saveAndBlock(command);
    }
    const linkedIssues = await this.issues.refs({
      organizationId: command.organizationId,
      projectKey: command.projectKey,
      issueIds: checkIn.linkedIssues.ids,
    });
    return { checkIn, linkedIssues };
  }

  /**
   * One transaction, so a refusal of the block takes the check-in back. The locks come before the
   * sprint is read: a check-in that waited for the completion of the sprint sees it completed.
   * The check-in is saved before the block, so a second one of the day is reported first.
   */
  private saveAndBlock(command: SendCheckInCommand): Promise<CheckIn> {
    const { organizationId, projectId } = command;
    return this.unitOfWork.run(async () => {
      await this.issues.hold({ organizationId, projectId });
      const checkIn = await this.save(command);
      // `CheckIn.send` does not let issues through without the text.
      await this.issues.block({
        organizationId,
        projectId,
        sprintId: checkIn.sprintId,
        issueIds: checkIn.linkedIssues.ids,
        actorUserId: command.userId,
        reason: checkIn.blockersText!.value,
      });
      // Inside the transaction, so the work that the block defers runs once for both.
      await this.report(checkIn, projectId);
      return checkIn;
    });
  }

  private report(checkIn: CheckIn, projectId: string): Promise<void> {
    return this.sentHandlers.notify({
      organizationId: checkIn.organizationId,
      projectId,
      sprintId: checkIn.sprintId,
    });
  }

  /** Checks the rules of sending and saves the check-in. */
  private async save(command: SendCheckInCommand): Promise<CheckIn> {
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
        linkedIssues: LinkedIssues.of(command.linkedIssueIds),
      },
      calendar: await this.calendars.of(command.organizationId, command.membershipId),
      now: this.clock.now(),
    });
    await this.checkIns.add(checkIn);
    return checkIn;
  }
}
