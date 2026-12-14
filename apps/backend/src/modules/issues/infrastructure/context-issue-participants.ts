import { Injectable } from '@nestjs/common';
import { FindActiveMembershipUseCase } from '../../organizations/application/use-cases/find-active-membership.use-case.js';
import { FilterProjectMembersUseCase } from '../../projects/application/use-cases/filter-project-members.use-case.js';
import { IssueParticipants } from '../application/ports/issue-participants.js';

/** The participants port on the exported use cases of `projects` and `organizations`. */
@Injectable()
export class ContextIssueParticipants extends IssueParticipants {
  constructor(
    private readonly projectMembers: FilterProjectMembersUseCase,
    private readonly activeMemberships: FindActiveMembershipUseCase,
  ) {
    super();
  }

  projectMembersAmong(
    organizationId: string,
    projectId: string,
    userIds: readonly string[],
  ): Promise<string[]> {
    return this.projectMembers.execute({ organizationId, projectId, userIds: [...userIds] });
  }

  async activeMembersAmong(organizationId: string, userIds: readonly string[]): Promise<string[]> {
    const active: string[] = [];
    for (const userId of new Set(userIds)) {
      const membershipId = await this.activeMemberships.execute({ organizationId, userId });
      if (membershipId !== null) active.push(userId);
    }
    return active;
  }
}
