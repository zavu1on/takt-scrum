import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { InvalidTransferTargetError } from '../../domain/organizations.errors.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { type OrganizationAsMember, asMember } from './organization-as-member.js';

export interface TransferOwnershipCommand {
  organizationId: string;
  /** Membership of the acting Owner. */
  membershipId: string;
  targetMembershipId: string;
}

/** The Owner gives the ownership to another active member and becomes an Admin. */
@Injectable()
export class TransferOwnershipUseCase {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * @returns the organization with the new, Admin membership of the former Owner
   * @throws OrganizationNotFoundError
   * @throws ForbiddenRoleError when the actor is not the Owner
   * @throws InvalidTransferTargetError when the target is the actor, removed or unknown
   */
  execute(command: TransferOwnershipCommand): Promise<OrganizationAsMember> {
    return this.unitOfWork.run(async () => {
      const { organization, membership } = asMember(
        await this.organizations.findByIdForUpdate(command.organizationId),
        command.membershipId,
      );
      const target = organization.memberships.find(
        (member) => member.id === command.targetMembershipId,
      );
      if (target === undefined) {
        throw new InvalidTransferTargetError('The new Owner is not a member of the organization');
      }
      organization.transferOwnership(membership, target);
      await this.organizations.save(organization);
      return { organization, membership: organization.membershipById(membership.id)! };
    });
  }
}
