import { Injectable } from '@nestjs/common';
import { ProjectNotFoundError } from '../../domain/projects.errors.js';
import { ProjectRepository } from '../ports/project.repository.js';
import { UnitOfWork } from '../ports/unit-of-work.js';

export interface RemoveProjectMemberCommand {
  organizationId: string;
  key: string;
  /** The organization membership of the member to remove. */
  membershipId: string;
}

/** Removes a member from a project. */
@Injectable()
export class RemoveProjectMemberUseCase {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * @throws ProjectNotFoundError when the organization has no project with the key
   * @throws ProjectMemberNotFoundError when the membership is not a member of the project
   * @throws LastProjectLeadError when the member is the only Lead
   */
  async execute(command: RemoveProjectMemberCommand): Promise<void> {
    await this.unitOfWork.run(async () => {
      const project = await this.projects.findByKeyForUpdate(command.organizationId, command.key);
      if (project === null) throw new ProjectNotFoundError(`Project not found: ${command.key}`);
      project.removeMember(command.membershipId);
      await this.projects.save(project);
    });
  }
}
