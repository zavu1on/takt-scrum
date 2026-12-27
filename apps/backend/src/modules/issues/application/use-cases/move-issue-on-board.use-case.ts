import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import type { BoardStatus, IssueStatuses } from '../../domain/issue-enums.js';
import { IssueFields, IssueValueChange } from '../../domain/issue-change.js';
import { IssueUpdatedEvent } from '../../domain/issue-event.js';
import { IssueRef } from '../../domain/issue-ref.js';
import { IssueNotFoundError } from '../../domain/issues.errors.js';
import { IssueActionHandlers } from '../issue-action-handlers.js';
import { BacklogSprints } from '../ports/backlog-sprints.js';
import { Clock } from '../ports/clock.js';
import { IssueActivityLog } from '../ports/issue-activity-log.js';
import { IssueRepository } from '../ports/issue.repository.js';
import { ProjectLock } from '../ports/project-lock.js';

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
    private readonly projects: ProjectLock,
    private readonly issues: IssueRepository,
    private readonly sprints: BacklogSprints,
    private readonly unitOfWork: UnitOfWork,
    private readonly activity: IssueActivityLog,
    private readonly clock: Clock,
    private readonly actions: IssueActionHandlers,
  ) {}

  /**
   * Locks the project row `FOR SHARE` and then the issue row `FOR UPDATE`. The history entry
   * refers to the project, and removing a member holds the project row while it clears the
   * assignee of the issues, so the other order would deadlock. Moving an issue in the backlog
   * locks the same issue row, so this action waits for it and reads the new sprint of the issue.
   * @throws IssueNotFoundError when the project has no such issue
   * @throws IssueNotOnBoardError when the issue is not in the active sprint
   */
  async execute(command: MoveIssueOnBoardCommand): Promise<void> {
    const ref = IssueRef.parse(command.ref, command.projectKey);
    await this.unitOfWork.run(async () => {
      await this.projects.holdShared(command.organizationId, command.projectId);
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
      const status = changes.find(
        (change): change is IssueValueChange =>
          change instanceof IssueValueChange && change.field === IssueFields.Status,
      );
      if (status === undefined) return;
      await this.actions.notify({
        kind: 'issueChanged',
        organizationId: issue.organizationId,
        projectId: issue.projectId,
        issueId: issue.id,
        actorUserId: command.actorUserId,
        occurredAt,
        sprintId: issue.sprintId,
        assigneeId: issue.assigneeId,
        assigned: false,
        statusChange: { from: status.from as IssueStatuses, to: status.to as IssueStatuses },
      });
    });
  }
}
