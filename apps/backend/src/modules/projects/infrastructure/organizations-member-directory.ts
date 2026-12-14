import { Injectable } from '@nestjs/common';
import { MembershipLookup } from '../../organizations/application/ports/membership-lookup.js';
import { ListMembersUseCase } from '../../organizations/application/use-cases/list-members.use-case.js';
import {
  type OrganizationMemberInfo,
  OrganizationMemberDirectory,
} from '../application/ports/organization-member-directory.js';

/** Reads the active members of an organization through the organizations context. */
@Injectable()
export class OrganizationsMemberDirectory extends OrganizationMemberDirectory {
  constructor(
    private readonly listMembers: ListMembersUseCase,
    private readonly memberships: MembershipLookup,
  ) {
    super();
  }

  async findActiveMembershipId(organizationId: string, userId: string): Promise<string | null> {
    const membership = await this.memberships.findActive(organizationId, userId);
    return membership?.membershipId ?? null;
  }

  async listActive(
    organizationId: string,
    actorMembershipId: string,
  ): Promise<OrganizationMemberInfo[]> {
    const members = await this.listMembers.execute({
      organizationId,
      membershipId: actorMembershipId,
    });
    return members.map(({ membership, user }) => ({
      membershipId: membership.id,
      userId: user.id,
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
    }));
  }
}
