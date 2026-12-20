import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { Clock } from '../ports/clock.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { MemberDepartureHandlers } from '../member-departure-handlers.js';
import { asMember } from './organization-as-member.js';

export interface LeaveOrganizationCommand {
  organizationId: string;
  membershipId: string;
}

/** An Admin or a Member leaves an organization and loses access to it. */
@Injectable()
export class LeaveOrganizationUseCase {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
    private readonly departures: MemberDepartureHandlers,
  ) {}

  /**
   * @throws OrganizationNotFoundError
   * @throws OwnerCannotLeaveError when the member is the Owner
   */
  async execute(command: LeaveOrganizationCommand): Promise<void> {
    await this.unitOfWork.run(async () => {
      const { organization, membership } = asMember(
        await this.organizations.findByIdForUpdate(command.organizationId),
        command.membershipId,
      );
      organization.leave(membership, this.clock.now());
      await this.organizations.save(organization);
      await this.departures.notify({
        organizationId: organization.id,
        membershipIds: [membership.id],
        userIds: [membership.userId],
        actorUserId: membership.userId,
      });
    });
  }
}
