import { Injectable } from '@nestjs/common';
import { newId } from '../../../../shared/domain/id.js';
import { IssueFields, IssueValueChange } from '../../domain/issue-change.js';
import { IssueUpdatedEvent } from '../../domain/issue-event.js';
import { IssueActionHandlers } from '../issue-action-handlers.js';
import { Clock } from '../ports/clock.js';
import { IssueActivityLog } from '../ports/issue-activity-log.js';
import { IssueRepository } from '../ports/issue.repository.js';

export interface ReleaseAssigneesCommand {
  organizationId: string;
  /** When given, only issues of this project are released. */
  projectId: string | null;
  userIds: readonly string[];
  /** The user whose action caused the release; the author of the history entries. */
  actorUserId: string;
}

/**
 * Clears the assignee of issues when users lose the right to work on them. It runs inside the
 * transaction of the action that caused the loss, so it opens no `UnitOfWork` of its own.
 */
@Injectable()
export class ReleaseAssigneesUseCase {
  constructor(
    private readonly issues: IssueRepository,
    private readonly activity: IssueActivityLog,
    private readonly clock: Clock,
    private readonly actions: IssueActionHandlers,
  ) {}

  async execute(command: ReleaseAssigneesCommand): Promise<void> {
    if (command.userIds.length === 0) return;
    const released = await this.issues.releaseAssignees(
      command.organizationId,
      command.projectId,
      command.userIds,
    );
    const occurredAt = this.clock.now();
    await this.activity.append(
      released.map((assignment) =>
        IssueUpdatedEvent.fromChange(
          new IssueValueChange(IssueFields.Assignee, assignment.assigneeId, null),
          { epics: [], labels: [] },
          {
            id: newId(),
            organizationId: command.organizationId,
            projectId: assignment.projectId,
            issueId: assignment.issueId,
            actorId: command.actorUserId,
            occurredAt,
          },
        ),
      ),
    );
    for (const assignment of released) {
      await this.actions.notify({
        kind: 'issueChanged',
        organizationId: command.organizationId,
        projectId: assignment.projectId,
        issueId: assignment.issueId,
        actorUserId: command.actorUserId,
        occurredAt,
        sprintId: assignment.sprintId,
        assigneeId: null,
        assigned: false,
        statusChange: null,
      });
    }
  }
}
