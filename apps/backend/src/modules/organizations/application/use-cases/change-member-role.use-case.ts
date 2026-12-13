import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import type { OrganizationRoles } from '../../domain/organization-roles.js';
import { MemberNotFoundError } from '../../domain/organizations.errors.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { UserDirectory } from '../ports/user-directory.js';
import { type MemberView, activeMemberById } from './member-view.js';
import { asMember } from './organization-as-member.js';

export interface ChangeMemberRoleCommand {
  organizationId: string;
  /** Membership of the acting member. */
  membershipId: string;
  targetMembershipId: string;
  role: OrganizationRoles;
}

/** An Owner or an Admin changes the role of a member between Admin and Member. */
@Injectable()
export class ChangeMemberRoleUseCase {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly users: UserDirectory,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * @throws OrganizationNotFoundError
   * @throws MemberNotFoundError when the target is not an active member
   * @throws ForbiddenRoleError when the actor is a Member, or an Admin changes the Owner
   * @throws RoleNotAssignableError when the role is `owner`
   * @throws OwnerRoleLockedError when the Owner changes their own role
   */
  execute(command: ChangeMemberRoleCommand): Promise<MemberView> {
    return this.unitOfWork.run(async () => {
      const { organization, membership } = asMember(
        await this.organizations.findByIdForUpdate(command.organizationId),
        command.membershipId,
      );
      const target = activeMemberById(organization, command.targetMembershipId);
      organization.changeRole(membership, target, command.role);
      await this.organizations.save(organization);
      const [user] = await this.users.findByIds([target.userId]);
      if (user === undefined) throw new MemberNotFoundError('Member not found');
      return { membership: organization.membershipById(target.id)!, user };
    });
  }
}
