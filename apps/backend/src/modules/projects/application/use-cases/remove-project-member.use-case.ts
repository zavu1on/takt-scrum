import { Injectable } from '@nestjs/common';
import { ProjectNotFoundError } from '../../domain/projects.errors.js';
import { OrganizationMemberDirectory } from '../ports/organization-member-directory.js';
import { ProjectMemberExitHandlers } from '../project-member-exit-handlers.js';
import { ProjectRepository } from '../ports/project.repository.js';
import { UnitOfWork } from '../ports/unit-of-work.js';

export interface RemoveProjectMemberCommand {
  organizationId: string;
  /** The active membership of the user who removes. */
  actorMembershipId: string;
  /** The user of the acting member; the author of the history entries that follow. */
  actorUserId: string;
  key: string;
  /** The organization membership of the member to remove. */
  membershipId: string;
}

/** Removes a member from a project. */
@Injectable()
export class RemoveProjectMemberUseCase {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly directory: OrganizationMemberDirectory,
    private readonly exits: ProjectMemberExitHandlers,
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
      const active = await this.directory.listActive(
        command.organizationId,
        command.actorMembershipId,
      );
      const removed = active.find((member) => member.membershipId === command.membershipId);
      if (removed !== undefined) {
        await this.exits.notify({
          organizationId: command.organizationId,
          projectId: project.id,
          userIds: [removed.userId],
          actorUserId: command.actorUserId,
        });
      }
    });
  }
}
