import { Injectable } from '@nestjs/common';
import { newId } from '../../../../shared/domain/id.js';
import type { ScrumRoles } from '../../domain/project-access.js';
import type { ProjectRoles } from '../../domain/project-roles.js';
import {
  OrganizationMemberNotFoundError,
  ProjectNotFoundError,
} from '../../domain/projects.errors.js';
import { Clock } from '../ports/clock.js';
import { OrganizationMemberDirectory } from '../ports/organization-member-directory.js';
import { ProjectRepository } from '../ports/project.repository.js';
import { UnitOfWork } from '../ports/unit-of-work.js';
import type { ProjectMemberView } from './project-member-view.js';

export interface AddProjectMemberCommand {
  organizationId: string;
  /** The active membership of the user who adds. */
  actorMembershipId: string;
  key: string;
  /** The organization membership to add. */
  membershipId: string;
  role: ProjectRoles;
  scrumRole?: ScrumRoles | null;
}

/** Adds an active member of the organization to a project. */
@Injectable()
export class AddProjectMemberUseCase {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly directory: OrganizationMemberDirectory,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws OrganizationMemberNotFoundError when the membership is removed, unknown or of another organization
   * @throws ProjectNotFoundError when the organization has no project with the key
   * @throws AlreadyProjectMemberError when the membership is already in the project
   */
  async execute(command: AddProjectMemberCommand): Promise<ProjectMemberView> {
    return this.unitOfWork.run(async () => {
      const project = await this.projects.findByKeyForUpdate(command.organizationId, command.key);
      if (project === null) throw new ProjectNotFoundError(`Project not found: ${command.key}`);
      // Read after the project lock, so that a departure that holds the lock has committed.
      const active = await this.directory.listActive(
        command.organizationId,
        command.actorMembershipId,
      );
      const info = active.find((candidate) => candidate.membershipId === command.membershipId);
      if (info === undefined) {
        throw new OrganizationMemberNotFoundError(
          `Organization member not found: ${command.membershipId}`,
        );
      }
      const added = project.addMember({
        id: newId(),
        membershipId: command.membershipId,
        role: command.role,
        scrumRole: command.scrumRole ?? null,
        addedAt: this.clock.now(),
      });
      await this.projects.save(project);
      return { member: added, info };
    });
  }
}
