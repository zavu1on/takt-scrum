import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import {
  IssueBlockedEvent,
  IssueDeletedEvent,
  IssueEventEpicChange,
  IssueUpdatedEvent,
  type IssueEvent,
  type IssueEventBase,
} from '../../domain/issue-event.js';
import { IssueTypes } from '../../domain/issue-enums.js';
import { IssueRef } from '../../domain/issue-ref.js';
import { IssueNotFoundError } from '../../domain/issues.errors.js';
import { BacklogSprints } from '../ports/backlog-sprints.js';
import { IssueActionHandlers } from '../issue-action-handlers.js';
import { Clock } from '../ports/clock.js';
import { IssueActivityLog } from '../ports/issue-activity-log.js';
import { IssueRepository } from '../ports/issue.repository.js';
import { ProjectLock } from '../ports/project-lock.js';
import { SprintScope } from '../ports/sprint-scope.js';

export interface DeleteIssueCommand {
  organizationId: string;
  projectId: string;
  projectKey: string;
  /** The segment of the address: a UUID or a key like `TKT-1`. */
  ref: string;
  /** The current user, the author of all events of the deletion. */
  actorUserId: string;
}

/**
 * Deletes an issue. The row stays with its rank and number. The children of a deleted epic lose
 * the epic, and the issues blocked by the deleted issue lose the link, in the same transaction.
 */
@Injectable()
export class DeleteIssueUseCase {
  constructor(
    private readonly issues: IssueRepository,
    private readonly projects: ProjectLock,
    private readonly sprints: BacklogSprints,
    private readonly sprintScope: SprintScope,
    private readonly unitOfWork: UnitOfWork,
    private readonly activity: IssueActivityLog,
    private readonly clock: Clock,
    private readonly actions: IssueActionHandlers,
  ) {}

  /**
   * The project is locked first: the history events reference the project row, and removing a
   * project member locks that row before the issue rows.
   * The backlog lock comes next, so deletions of a project run one after another and two issues
   * that block each other cannot wait for each other. The issue row follows, then the rows of the
   * epic children and blocked issues, which the update and block use cases lock before their own.
   * @throws IssueNotFoundError when the project has no issue with this reference, or it is deleted
   */
  async execute(command: DeleteIssueCommand): Promise<void> {
    const ref = IssueRef.parse(command.ref, command.projectKey);
    await this.unitOfWork.run(async () => {
      await this.projects.holdShared(command.organizationId, command.projectId);
      await this.issues.lockBacklog(command.projectId);
      const issue = await this.issues.findByRefForUpdate(command.projectId, ref);
      if (issue === null) throw new IssueNotFoundError('The issue is not found in the project');

      const occurredAt = this.clock.now();
      issue.delete(occurredAt);
      await this.issues.save(issue);

      // An issue taken out of the active sprint leaves its scope; the history of a deleted issue is not shown.
      const sprint =
        issue.sprintId === null
          ? null
          : await this.sprints.findSprint(command.projectId, issue.sprintId);
      if (sprint !== null && sprint.status === 'active') {
        await this.sprintScope.issueRemoved({
          organizationId: issue.organizationId,
          projectId: issue.projectId,
          sprintId: sprint.id,
          issueId: issue.id,
          actorUserId: command.actorUserId,
          at: occurredAt,
          points: issue.storyPoints?.value ?? null,
        });
      }

      const base = (issueId: string): IssueEventBase => ({
        id: newId(),
        organizationId: issue.organizationId,
        projectId: issue.projectId,
        issueId,
        actorId: command.actorUserId,
        occurredAt,
      });
      const events: IssueEvent[] = [];
      if (issue.type === IssueTypes.Epic) {
        const epic = { id: issue.id, key: issue.key(command.projectKey), title: issue.title.value };
        for (const childId of await this.issues.detachChildren(issue.id)) {
          events.push(
            IssueUpdatedEvent.restore(base(childId), new IssueEventEpicChange(epic, null)),
          );
        }
      }
      for (const cleared of await this.issues.clearBlockingLinks(issue.id)) {
        events.push(IssueBlockedEvent.of(base(cleared.issueId), cleared.reason, null));
      }
      events.push(IssueDeletedEvent.of(base(issue.id)));
      await this.activity.append(events);
      await this.actions.notify({
        kind: 'issueDeleted',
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
