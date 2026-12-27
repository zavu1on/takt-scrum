import { Injectable } from '@nestjs/common';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { UserDirectory } from '../ports/user-directory.js';
import { asMember } from './organization-as-member.js';
import { activeMemberViews, type MemberView } from './member-view.js';

export interface ListMembersCommand {
  organizationId: string;
  membershipId: string;
}

/** Lists the active members of an organization. Every member may ask for it. */
@Injectable()
export class ListMembersUseCase {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly users: UserDirectory,
  ) {}

  /** @throws OrganizationNotFoundError */
  async execute(command: ListMembersCommand): Promise<MemberView[]> {
    const { organization } = asMember(
      await this.organizations.findById(command.organizationId),
      command.membershipId,
    );
    return activeMemberViews(organization, this.users);
  }
}
