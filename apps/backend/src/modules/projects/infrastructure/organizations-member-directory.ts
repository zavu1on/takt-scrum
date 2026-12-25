import { Injectable } from '@nestjs/common';
import { FindActiveMembershipUseCase } from '../../organizations/application/use-cases/find-active-membership.use-case.js';
import { ListActiveMembersUseCase } from '../../organizations/application/use-cases/list-active-members.use-case.js';
import { ListMembersUseCase } from '../../organizations/application/use-cases/list-members.use-case.js';
import type { MemberView } from '../../organizations/application/use-cases/member-view.js';
import {
  type OrganizationMemberInfo,
  OrganizationMemberDirectory,
} from '../application/ports/organization-member-directory.js';
import type { AccessOrganizationRoles } from '../domain/project-access.js';

/** Reads the active members of an organization through the organizations context. */
@Injectable()
export class OrganizationsMemberDirectory extends OrganizationMemberDirectory {
  constructor(
    private readonly listMembers: ListMembersUseCase,
    private readonly findActiveMembership: FindActiveMembershipUseCase,
    private readonly listActiveMembers: ListActiveMembersUseCase,
  ) {
    super();
  }

  async findActiveMembershipId(organizationId: string, userId: string): Promise<string | null> {
    return this.findActiveMembership.execute({ organizationId, userId });
  }

  async listActive(
    organizationId: string,
    actorMembershipId: string,
  ): Promise<OrganizationMemberInfo[]> {
    const members = await this.listMembers.execute({
      organizationId,
      membershipId: actorMembershipId,
    });
    return members.map(toInfo);
  }

  async listAllActive(organizationId: string): Promise<OrganizationMemberInfo[]> {
    const members = await this.listActiveMembers.execute({ organizationId });
    return members.map(toInfo);
  }
}

function toInfo({ membership, user }: MemberView): OrganizationMemberInfo {
  return {
    membershipId: membership.id,
    userId: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    // The organization roles and their copy in the projects context hold the same values.
    organizationRole: membership.role as string as AccessOrganizationRoles,
  };
}
