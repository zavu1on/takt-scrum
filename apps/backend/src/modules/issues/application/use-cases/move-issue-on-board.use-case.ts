import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import type { BoardStatus } from '../../domain/issue-enums.js';
import { IssueUpdatedEvent } from '../../domain/issue-event.js';
import { IssueRef } from '../../domain/issue-ref.js';
import { IssueNotFoundError } from '../../domain/issues.errors.js';
import { BacklogSprints } from '../ports/backlog-sprints.js';
import { Clock } from '../ports/clock.js';
import { IssueActivityLog } from '../ports/issue-activity-log.js';
import { IssueRepository } from '../ports/issue.repository.js';

export interface MoveIssueOnBoardCommand {
  organizationId: string;
  projectId: string;
  projectKey: string;
  /** The segment of the address: a UUID or a key like `TKT-1`. */
  ref: string;
  status: BoardStatus;
  /** The current user, the author of the history entry. */
  actorUserId: string;
}

/** Moves an issue of the active sprint to a column of the board. */
@Injectable()
export class MoveIssueOnBoardUseCase {
  constructor(
    private readonly issues: IssueRepository,
    private readonly sprints: BacklogSprints,
    private readonly unitOfWork: UnitOfWork,
    private readonly activity: IssueActivityLog,
    private readonly clock: Clock,
  ) {}

  /**
   * Only the row of the issue is locked, `FOR UPDATE`. Moving an issue in the backlog takes the
   * backlog lock first and the issue row after it, so the two actions wait for each other
   * without a deadlock, and the move to the board reads the new sprint of the issue.
   * @throws IssueNotFoundError when the project has no such issue
   * @throws IssueNotOnBoardError when the issue is not in the active sprint
   */
  async execute(command: MoveIssueOnBoardCommand): Promise<void> {
    const ref = IssueRef.parse(command.ref, command.projectKey);
    await this.unitOfWork.run(async () => {
      const issue = await this.issues.findByRefForUpdate(command.projectId, ref);
      if (issue === null) throw new IssueNotFoundError('The issue is not found in the project');

      // The sprint row is read without a lock: a sprint that completes later takes the issue rows.
      const sprint =
        issue.sprintId === null
          ? null
          : await this.sprints.findSprint(command.projectId, issue.sprintId);
      const occurredAt = this.clock.now();
      const changes = issue.moveOnBoard(command.status, {
        activeSprintId: sprint?.status === 'active' ? sprint.id : null,
        now: occurredAt,
      });
      await this.issues.save(issue);
      if (changes.length === 0) return;
      await this.activity.append(
        changes.map((change) =>
          IssueUpdatedEvent.fromChange(
            change,
            { epics: [], labels: [] },
            {
              id: newId(),
              organizationId: issue.organizationId,
              projectId: issue.projectId,
              issueId: issue.id,
              actorId: command.actorUserId,
              occurredAt,
            },
          ),
        ),
      );
    });
  }
}
