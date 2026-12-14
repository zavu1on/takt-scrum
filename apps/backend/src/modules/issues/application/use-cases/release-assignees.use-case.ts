import { Injectable } from '@nestjs/common';
import { IssueRepository } from '../ports/issue.repository.js';

export interface ReleaseAssigneesCommand {
  organizationId: string;
  /** When given, only issues of this project are released. */
  projectId: string | null;
  userIds: readonly string[];
}

/**
 * Clears the assignee of issues when users lose the right to work on them. It runs inside the
 * transaction of the action that caused the loss, so it opens no `UnitOfWork` of its own.
 */
@Injectable()
export class ReleaseAssigneesUseCase {
  constructor(private readonly issues: IssueRepository) {}

  async execute(command: ReleaseAssigneesCommand): Promise<void> {
    if (command.userIds.length === 0) return;
    await this.issues.releaseAssignees(command.organizationId, command.projectId, command.userIds);
  }
}
