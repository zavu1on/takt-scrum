import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import { BlockReason } from '../../domain/block-reason.js';
import { IssueBlocker } from '../../domain/issue-blocker.js';
import { IssueBlockedEvent, type BlockingIssueSnapshot } from '../../domain/issue-event.js';
import { IssueRef } from '../../domain/issue-ref.js';
import { BlockingIssueNotFoundError, IssueNotFoundError } from '../../domain/issues.errors.js';
import { Clock } from '../ports/clock.js';
import { IssueActivityLog } from '../ports/issue-activity-log.js';
import { IssueRepository } from '../ports/issue.repository.js';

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
    private readonly unitOfWork: UnitOfWork,
    private readonly activity: IssueActivityLog,
    private readonly clock: Clock,
  ) {}

  /**
   * The issue row is locked before the blocking issue row, in the order of `UpdateIssueUseCase`.
   * @throws InvalidBlockReasonError when the reason is empty or longer than 500 characters
   * @throws IssueNotFoundError when the project has no issue with this reference
   * @throws BlockingIssueNotFoundError when the blocking issue is not in the project or is the issue itself
   */
  async execute(command: BlockIssueCommand): Promise<void> {
    const ref = IssueRef.parse(command.ref, command.projectKey);
    const reason = BlockReason.of(command.reason);
    await this.unitOfWork.run(async () => {
      const issue = await this.issues.findByRefForUpdate(command.projectId, ref);
      if (issue === null) throw new IssueNotFoundError('The issue is not found in the project');

      let snapshot: BlockingIssueSnapshot | null = null;
      if (command.blockingIssueId !== null) {
        const blocking = await this.issues.findBlockingIssueForShare(
          command.projectId,
          command.blockingIssueId,
        );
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
      await this.activity.append([
        IssueBlockedEvent.of(
          {
            id: newId(),
            organizationId: issue.organizationId,
            projectId: issue.projectId,
            issueId: issue.id,
            actorId: command.actorUserId,
            occurredAt: this.clock.now(),
          },
          reason.value,
          snapshot,
        ),
      ]);
    });
  }
}
