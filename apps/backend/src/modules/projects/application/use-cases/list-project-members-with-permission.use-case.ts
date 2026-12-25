import { Injectable } from '@nestjs/common';
import { ProjectAccess, type ProjectPermissions } from '../../domain/project-access.js';
import { ProjectNotFoundError } from '../../domain/projects.errors.js';
import { OrganizationMemberDirectory } from '../ports/organization-member-directory.js';
import { ProjectRepository } from '../ports/project.repository.js';
import type { ProjectMemberView } from './project-member-view.js';

export interface ListProjectMembersWithPermissionCommand {
  organizationId: string;
  /** The active membership of the user who asks. */
  actorMembershipId: string;
  projectKey: string;
  permission: ProjectPermissions;
}

/**
 * Lists the explicit members of a project who have the permission. Owner and Admin outside the
 * project are not listed, although they have every permission.
 */
@Injectable()
export class ListProjectMembersWithPermissionUseCase {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly directory: OrganizationMemberDirectory,
  ) {}

  /**
   * @returns members whose membership is active, ordered by name
   * @throws ProjectNotFoundError when the organization has no project with the key
   */
  async execute(command: ListProjectMembersWithPermissionCommand): Promise<ProjectMemberView[]> {
    const { organizationId, projectKey } = command;
    const project = await this.projects.findByKey(organizationId, projectKey);
    if (project === null) throw new ProjectNotFoundError(`Project not found: ${projectKey}`);
    const active = await this.directory.listActive(organizationId, command.actorMembershipId);
    const byMembership = new Map(active.map((info) => [info.membershipId, info]));
    return project.members
      .flatMap((member) => {
        const info = byMembership.get(member.membershipId);
        if (info === undefined) return [];
        const access = ProjectAccess.of(info.organizationRole, member);
        return access.can(command.permission) ? [{ member, info }] : [];
      })
      .sort((a, b) => a.info.name.localeCompare(b.info.name, 'ru'));
  }
}
