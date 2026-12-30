import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import { IssueUnblockedEvent } from '../../domain/issue-event.js';
import { IssueRef } from '../../domain/issue-ref.js';
import { IssueNotFoundError } from '../../domain/issues.errors.js';
import { IssueActionHandlers } from '../issue-action-handlers.js';
import { Clock } from '../ports/clock.js';
import { IssueActivityLog } from '../ports/issue-activity-log.js';
import { IssueRepository } from '../ports/issue.repository.js';
import { ProjectLock } from '../ports/project-lock.js';

export interface UnblockIssueCommand {
  organizationId: string;
  projectId: string;
  projectKey: string;
  /** The segment of the address: a UUID or a key like `TKT-1`. */
  ref: string;
  /** The current user, the author of the history event. */
  actorUserId: string;
}

/** Removes the block of an issue. An issue that is not blocked stays as it is. */
@Injectable()
export class UnblockIssueUseCase {
  constructor(
    private readonly issues: IssueRepository,
    private readonly projects: ProjectLock,
    private readonly unitOfWork: UnitOfWork,
    private readonly activity: IssueActivityLog,
    private readonly clock: Clock,
    private readonly actions: IssueActionHandlers,
  ) {}

  /**
   * The project is locked first, then the issue row: the history event references the project row,
   * and removing a project member locks that row before the issue rows.
   * @throws IssueNotFoundError when the project has no issue with this reference
   */
  async execute(command: UnblockIssueCommand): Promise<void> {
    const ref = IssueRef.parse(command.ref, command.projectKey);
    await this.unitOfWork.run(async () => {
      await this.projects.holdShared(command.organizationId, command.projectId);
      const issue = await this.issues.findByRefForUpdate(command.projectId, ref);
      if (issue === null) throw new IssueNotFoundError('The issue is not found in the project');
      if (!issue.unblock()) return;
      await this.issues.save(issue);
      const occurredAt = this.clock.now();
      await this.activity.append([
        IssueUnblockedEvent.of({
          id: newId(),
          organizationId: issue.organizationId,
          projectId: issue.projectId,
          issueId: issue.id,
          actorId: command.actorUserId,
          occurredAt,
        }),
      ]);
      await this.actions.notify({
        kind: 'issueBlockChanged',
        organizationId: issue.organizationId,
        projectId: issue.projectId,
        issueId: issue.id,
        actorUserId: command.actorUserId,
        occurredAt,
        sprintId: issue.sprintId,
      });
    });
  }
}
