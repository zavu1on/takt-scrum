import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { Clock } from '../ports/clock.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { MemberDepartureHandlers } from '../member-departure-handlers.js';
import { activeMemberById } from './member-view.js';
import { asMember } from './organization-as-member.js';

export interface RemoveMemberCommand {
  organizationId: string;
  /** Membership of the acting member. */
  membershipId: string;
  targetMembershipId: string;
}

/** An Owner or an Admin removes a member, who loses access at once. */
@Injectable()
export class RemoveMemberUseCase {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
    private readonly departures: MemberDepartureHandlers,
  ) {}

  /**
   * @throws OrganizationNotFoundError
   * @throws MemberNotFoundError when the target is not an active member
   * @throws ForbiddenRoleError when the actor is a Member, or an Admin removes the Owner
   * @throws CannotRemoveSelfError when the actor removes their own membership
   */
  async execute(command: RemoveMemberCommand): Promise<void> {
    await this.unitOfWork.run(async () => {
      const { organization, membership } = asMember(
        await this.organizations.findByIdForUpdate(command.organizationId),
        command.membershipId,
      );
      const target = activeMemberById(organization, command.targetMembershipId);
      organization.removeMember(membership, target, this.clock.now());
      await this.organizations.save(organization);
      await this.departures.notify({
        organizationId: organization.id,
        membershipIds: [target.id],
        userIds: [target.userId],
        actorUserId: membership.userId,
      });
    });
  }
}
