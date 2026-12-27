import { Injectable } from '@nestjs/common';
import { IssueRepository } from '../ports/issue.repository.js';
import { ProjectLock } from '../ports/project-lock.js';

export interface LockBacklogCommand {
  organizationId: string;
  projectId: string;
}

/**
 * Lets another context lock the project and its backlog before it takes its own locks, in the
 * order that the issue use cases follow.
 */
@Injectable()
export class LockBacklogUseCase {
  constructor(
    private readonly issues: IssueRepository,
    private readonly projects: ProjectLock,
  ) {}

  /** Takes the project `FOR SHARE`, then the issue counter, until the end of the active `UnitOfWork`. */
  async execute(command: LockBacklogCommand): Promise<void> {
    await this.projects.holdShared(command.organizationId, command.projectId);
    await this.issues.lockBacklog(command.projectId);
  }
}
