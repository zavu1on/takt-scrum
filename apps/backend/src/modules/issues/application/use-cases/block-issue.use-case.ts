import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import { BlockReason } from '../../domain/block-reason.js';
import { IssueBlocker } from '../../domain/issue-blocker.js';
import { IssueBlockedEvent, type BlockingIssueSnapshot } from '../../domain/issue-event.js';
import { IssueRef } from '../../domain/issue-ref.js';
import { BlockingIssueNotFoundError, IssueNotFoundError } from '../../domain/issues.errors.js';
import { IssueActionHandlers } from '../issue-action-handlers.js';
import { Clock } from '../ports/clock.js';
import { IssueActivityLog } from '../ports/issue-activity-log.js';
import { IssueRepository } from '../ports/issue.repository.js';
import { ProjectLock } from '../ports/project-lock.js';

export interface BlockIssueCommand {
  organizationId: string;
  projectId: string;
  projectKey: string;
  /** The segment of the address: a UUID or a key like `TKT-1`. */
  ref: string;
  /** The current user, the author of the history event. */
  actorUserId: string;
  reason: string;
  blockingIssueId: string | null;
}

/** Blocks an issue, or replaces the reason and the blocking issue of a blocked one. */
@Injectable()
export class BlockIssueUseCase {
  constructor(
    private readonly issues: IssueRepository,
    private readonly projects: ProjectLock,
    private readonly unitOfWork: UnitOfWork,
    private readonly activity: IssueActivityLog,
    private readonly clock: Clock,
    private readonly actions: IssueActionHandlers,
  ) {}

  /**
   * The project is locked first: the history event references the project row, and removing a
   * project member locks that row before the issue rows.
   * The blocking issue row is locked `FOR SHARE` before the issue row `FOR UPDATE`: the referenced
   * row comes before the referencing one, as in `UpdateIssueUseCase` and `DeleteIssueUseCase`.
   * With a blocking issue two issue rows are locked, so the backlog of the project is locked first.
   * The start and the completion of a sprint lock the issue rows in rank order under the same
   * lock, and without it they could wait for each other. One issue row alone needs no such lock.
   * @throws InvalidBlockReasonError when the reason is empty or longer than 500 characters
   * @throws IssueNotFoundError when the project has no issue with this reference
   * @throws BlockingIssueNotFoundError when the blocking issue is not in the project or is the issue itself
   */
  async execute(command: BlockIssueCommand): Promise<void> {
    const ref = IssueRef.parse(command.ref, command.projectKey);
    const reason = BlockReason.of(command.reason);
    await this.unitOfWork.run(async () => {
      await this.projects.holdShared(command.organizationId, command.projectId);
      if (command.blockingIssueId !== null) await this.issues.lockBacklog(command.projectId);
      // The blocking issue is locked before the issue, because deleting it locks it first.
      const blocking =
        command.blockingIssueId === null
          ? null
          : await this.issues.findBlockingIssueForShare(command.projectId, command.blockingIssueId);
      const issue = await this.issues.findByRefForUpdate(command.projectId, ref);
      if (issue === null) throw new IssueNotFoundError('The issue is not found in the project');

      let snapshot: BlockingIssueSnapshot | null = null;
      if (command.blockingIssueId !== null) {
        if (blocking === null) {
          throw new BlockingIssueNotFoundError('The blocking issue is not found in the project');
        }
        snapshot = {
          id: blocking.id,
          key: `${command.projectKey}-${blocking.number}`,
          title: blocking.title,
        };
      }

      const changed = issue.block(IssueBlocker.of(reason, command.blockingIssueId));
      if (!changed) return;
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
          snapshot,
        ),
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
