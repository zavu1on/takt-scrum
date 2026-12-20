import { Injectable } from '@nestjs/common';
import type { Project } from '../../domain/project.js';
import { ProjectRoles } from '../../domain/project-roles.js';
import { OrganizationMemberDirectory } from '../ports/organization-member-directory.js';
import type { ProjectMemberView } from './project-member-view.js';

export interface ListProjectMembersCommand {
  /** The project that `ProjectAccessGuard` resolved. */
  project: Project;
  /** The active membership of the user who asks. */
  actorMembershipId: string;
}

const ROLE_ORDER: Record<ProjectRoles, number> = {
  [ProjectRoles.Lead]: 0,
  [ProjectRoles.Member]: 1,
  [ProjectRoles.Viewer]: 2,
};

/** Lists the explicit members of a project. Owner and Admin outside the project are not listed. */
@Injectable()
export class ListProjectMembersUseCase {
  constructor(private readonly directory: OrganizationMemberDirectory) {}

  /** @returns members whose membership is active, ordered by role and then by name */
  async execute(command: ListProjectMembersCommand): Promise<ProjectMemberView[]> {
    const { project } = command;
    const active = await this.directory.listActive(
      project.organizationId,
      command.actorMembershipId,
    );
    const byMembership = new Map(active.map((info) => [info.membershipId, info]));
    return project.members
      .flatMap((member) => {
        const info = byMembership.get(member.membershipId);
        return info === undefined ? [] : [{ member, info }];
      })
      .sort(
        (a, b) =>
          ROLE_ORDER[a.member.role] - ROLE_ORDER[b.member.role] ||
          a.info.name.localeCompare(b.info.name, 'ru'),
      );
  }
}
