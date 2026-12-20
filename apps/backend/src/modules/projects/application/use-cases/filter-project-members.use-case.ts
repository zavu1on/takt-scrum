import { Injectable } from '@nestjs/common';
import { OrganizationMemberDirectory } from '../ports/organization-member-directory.js';
import { ProjectRepository } from '../ports/project.repository.js';

export interface FilterProjectMembersCommand {
  organizationId: string;
  projectId: string;
  userIds: string[];
}

/** Picks the users who are explicit members of a project from a list of user ids. */
@Injectable()
export class FilterProjectMembersUseCase {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly directory: OrganizationMemberDirectory,
  ) {}

  /**
   * A member of any role counts, but only with an active membership in the organization.
   * An Owner or Admin outside the project does not count.
   * @returns the user ids that qualify, in the order of `userIds`, without repeats
   */
  async execute(command: FilterProjectMembersCommand): Promise<string[]> {
    const project = await this.projects.findByIdForShare(command.organizationId, command.projectId);
    if (project === null) return [];
    const memberIds = new Set(project.members.map((member) => member.membershipId));
    const result: string[] = [];
    for (const userId of new Set(command.userIds)) {
      const membershipId = await this.directory.findActiveMembershipId(
        command.organizationId,
        userId,
      );
      if (membershipId !== null && memberIds.has(membershipId)) result.push(userId);
    }
    return result;
  }
}
