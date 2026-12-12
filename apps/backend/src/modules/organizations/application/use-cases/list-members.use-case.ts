import { Injectable } from '@nestjs/common';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { UserDirectory } from '../ports/user-directory.js';
import { asMember } from './organization-as-member.js';
import type { MemberView } from './member-view.js';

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
    const active = organization.memberships.filter((member) => member.isActive);
    const users = await this.users.findByIds(active.map((member) => member.userId));
    const byId = new Map(users.map((user) => [user.id, user]));
    // A member whose user is gone from the directory (a deleted account) is not listed.
    return active.flatMap((membership) => {
      const user = byId.get(membership.userId);
      return user === undefined ? [] : [{ membership, user }];
    });
  }
}
