import { Injectable } from '@nestjs/common';
import { ProjectRoles } from '../../domain/project-roles.js';
import { OrganizationMemberDirectory } from '../ports/organization-member-directory.js';
import { ProjectRepository } from '../ports/project.repository.js';

export interface CheckProjectAssigneeCommand {
  organizationId: string;
  projectId: string;
  userId: string;
}

/** Tells whether a user may be the assignee of issues of a project. */
@Injectable()
export class CheckProjectAssigneeUseCase {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly directory: OrganizationMemberDirectory,
  ) {}

  /**
   * Takes a shared lock on the project row. Removing a member from the project locks the same row
   * for update, so a member who passes the check cannot leave before the caller commits.
   * Only an explicit Lead or Member counts; an Owner outside the project does not.
   * @returns whether the user has an active membership that is a Lead or a Member of the project
   */
  async execute(command: CheckProjectAssigneeCommand): Promise<boolean> {
    const project = await this.projects.findByIdForShare(command.organizationId, command.projectId);
    if (project === null) return false;
    const membershipId = await this.directory.findActiveMembershipId(
      command.organizationId,
      command.userId,
    );
    if (membershipId === null) return false;
    const member = project.members.find((candidate) => candidate.membershipId === membershipId);
    return member?.role === ProjectRoles.Lead || member?.role === ProjectRoles.Member;
  }
}
