import { Injectable } from '@nestjs/common';
import type { ScrumRoles } from '../../domain/project-access.js';
import type { ProjectRoles } from '../../domain/project-roles.js';
import { ProjectMemberNotFoundError, ProjectNotFoundError } from '../../domain/projects.errors.js';
import { OrganizationMemberDirectory } from '../ports/organization-member-directory.js';
import { ProjectRepository } from '../ports/project.repository.js';
import { UnitOfWork } from '../ports/unit-of-work.js';
import type { ProjectMemberView } from './project-member-view.js';

export interface ChangeProjectMemberCommand {
  organizationId: string;
  /** The active membership of the user who changes. */
  actorMembershipId: string;
  key: string;
  /** The organization membership of the member to change. */
  membershipId: string;
  role?: ProjectRoles;
  /** `null` clears the scrum role, a missing field keeps it. */
  scrumRole?: ScrumRoles | null;
}

/** Changes the role, the scrum role or both of a project member. */
@Injectable()
export class ChangeProjectMemberUseCase {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly directory: OrganizationMemberDirectory,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * @throws ProjectNotFoundError when the organization has no project with the key
   * @throws ProjectMemberNotFoundError when the membership is not a member of the project
   * @throws LastProjectLeadError when the change would leave the project without a Lead
   */
  async execute(command: ChangeProjectMemberCommand): Promise<ProjectMemberView> {
    const member = await this.unitOfWork.run(async () => {
      const project = await this.projects.findByKeyForUpdate(command.organizationId, command.key);
      if (project === null) throw new ProjectNotFoundError(`Project not found: ${command.key}`);
      const changed = project.changeMember(command.membershipId, {
        role: command.role,
        scrumRole: command.scrumRole,
      });
      await this.projects.save(project);
      return changed;
    });
    const active = await this.directory.listActive(
      command.organizationId,
      command.actorMembershipId,
    );
    const info = active.find((candidate) => candidate.membershipId === command.membershipId);
    if (info === undefined) {
      throw new ProjectMemberNotFoundError(`Not a project member: ${command.membershipId}`);
    }
    return { member, info };
  }
}
