import { Injectable } from '@nestjs/common';
import { OrganizationMemberDirectory } from '../ports/organization-member-directory.js';
import { ProjectRepository } from '../ports/project.repository.js';
import type { ProjectMemberView } from './project-member-view.js';

export interface ListProjectMembersForShareCommand {
  organizationId: string;
  projectId: string;
}

/**
 * Lists the explicit members of a project with their roles for another context that writes about
 * them. An Owner or Admin outside the project is not listed. It does not check who asks.
 */
@Injectable()
export class ListProjectMembersForShareUseCase {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly directory: OrganizationMemberDirectory,
  ) {}

  /**
   * Takes a shared lock on the project row until the end of the active `UnitOfWork`, so a member
   * cannot be removed before the writes of the caller are committed.
   * @returns members whose membership is active; none when the organization has no such project
   */
  async execute(command: ListProjectMembersForShareCommand): Promise<ProjectMemberView[]> {
    const { organizationId, projectId } = command;
    const project = await this.projects.findByIdForShare(organizationId, projectId);
    if (project === null) return [];
    const active = await this.directory.listAllActive(organizationId);
    const byMembership = new Map(active.map((info) => [info.membershipId, info]));
    return project.members.flatMap((member) => {
      const info = byMembership.get(member.membershipId);
      return info === undefined ? [] : [{ member, info }];
    });
  }
}
