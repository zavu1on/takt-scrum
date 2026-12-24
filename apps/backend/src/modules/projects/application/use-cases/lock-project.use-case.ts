import { Injectable } from '@nestjs/common';
import { ProjectRepository } from '../ports/project.repository.js';

export interface LockProjectCommand {
  organizationId: string;
  projectId: string;
}

/** Keeps a project and its members as they are while another context changes its data. */
@Injectable()
export class LockProjectUseCase {
  constructor(private readonly projects: ProjectRepository) {}

  /**
   * Takes a shared lock on the project row until the end of the active `UnitOfWork`. Removing or
   * demoting a member locks the same row for update, so the two actions run one after another.
   */
  async execute(command: LockProjectCommand): Promise<void> {
    await this.projects.findByIdForShare(command.organizationId, command.projectId);
  }
}
