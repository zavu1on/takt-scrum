import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import { BlockReason } from '../../domain/block-reason.js';
import { IssueBlockedEvent } from '../../domain/issue-event.js';
import { IssueRefById } from '../../domain/issue-ref.js';
import type { Issue } from '../../domain/issue.js';
import { SprintIssuesUnavailableError } from '../../domain/issues.errors.js';
import { IssueActionHandlers } from '../issue-action-handlers.js';
import { Clock } from '../ports/clock.js';
import { IssueActivityLog } from '../ports/issue-activity-log.js';
import { IssueRepository } from '../ports/issue.repository.js';
import { ProjectLock } from '../ports/project-lock.js';

export interface BlockSprintIssuesCommand {
  organizationId: string;
  projectId: string;
  sprintId: string;
  issueIds: readonly string[];
  /** The current user, the author of the history events. */
  actorUserId: string;
  reason: string;
}

/** Blocks several issues of a sprint with one reason. */
@Injectable()
export class BlockSprintIssuesUseCase {
  constructor(
    private readonly issues: IssueRepository,
    private readonly projects: ProjectLock,
    private readonly unitOfWork: UnitOfWork,
    private readonly activity: IssueActivityLog,
    private readonly clock: Clock,
    private readonly actions: IssueActionHandlers,
  ) {}

  /**
   * Locks the project, the backlog and then the issue rows, so it is safe to call it without
   * `LockBacklogUseCase`. A blocked issue keeps its block and gets no event.
   * @throws SprintIssuesUnavailableError with all issues that are not open in the sprint
   * @throws InvalidBlockReasonError when the reason is empty or longer than 500 characters
   */
  async execute(command: BlockSprintIssuesCommand): Promise<void> {
    const reason = BlockReason.of(command.reason);
    await this.unitOfWork.run(async () => {
      await this.projects.holdShared(command.organizationId, command.projectId);
      await this.issues.lockBacklog(command.projectId);
      // Every issue is checked before the first one changes.
      const open: Issue[] = [];
      const unavailable: string[] = [];
      for (const issueId of command.issueIds) {
        const issue = await this.issues.findByRefForUpdate(
          command.projectId,
          new IssueRefById(issueId),
        );
        if (issue?.isOpenInSprint(command.sprintId)) open.push(issue);
        else unavailable.push(issueId);
      }
      if (unavailable.length > 0) throw new SprintIssuesUnavailableError(unavailable);
      for (const issue of open) {
        if (!issue.blockIfFree(reason)) continue;
        await this.issues.save(issue);
        const occurredAt = this.clock.now();
        await this.activity.append([
          IssueBlockedEvent.of(
            {
              id: newId(),
              organizationId: issue.organizationId,
              projectId: issue.projectId,
              issueId: issue.id,
              actorId: command.actorUserId,
              occurredAt,
            },
            reason.value,
            null,
          ),
        ]);
        await this.actions.notify({
          kind: 'issueBlockChanged',
          organizationId: issue.organizationId,
          projectId: issue.projectId,
          issueId: issue.id,
          actorUserId: command.actorUserId,
          occurredAt,
          sprintId: command.sprintId,
        });
      }
    });
  }
}
