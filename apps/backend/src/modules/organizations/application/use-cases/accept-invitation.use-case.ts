import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import type { Membership } from '../../domain/membership.js';
import type { Organization } from '../../domain/organization.js';
import { InvitationNotFoundError } from '../../domain/organizations.errors.js';
import { Clock } from '../ports/clock.js';
import { InvitationRepository } from '../ports/invitation.repository.js';
import { InvitationTokens } from '../ports/invitation-tokens.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { type AnswerInvitationCommand, locateInvitation } from './locate-invitation.js';

export interface AcceptedInvitation {
  organization: Organization;
  membership: Membership;
}

/** The invitee accepts a pending invitation and joins the organization with the invited role. */
@Injectable()
export class AcceptInvitationUseCase {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly invitations: InvitationRepository,
    private readonly tokens: InvitationTokens,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws InvitationNotFoundError when the invitation is unknown, hidden from the user or its organization is deleted
   * @throws InvitationExpiredError when the term is over
   * @throws InvitationNotPendingError when the invitation is already answered or revoked
   * @throws InvitationEmailMismatchError when the email of the user is not the invited one
   */
  execute(command: AnswerInvitationCommand): Promise<AcceptedInvitation> {
    const now = this.clock.now();
    return this.unitOfWork.run(async () => {
      const found = await locateInvitation(
        this.invitations,
        this.tokens,
        command.ref,
        command.user,
      );
      const organization = await this.organizations.findByIdForUpdate(found.organizationId);
      if (organization === null || organization.deletedAt !== null) {
        throw new InvitationNotFoundError('Invitation not found');
      }
      // Read again under the lock, so two answers at once cannot both see it pending.
      const invitation = (await this.invitations.findById(found.id)) ?? found;
      invitation.accept(command.user.email, now);
      const membership = organization.admit(command.user.id, newId(), invitation.role, now);
      await this.organizations.save(organization);
      await this.invitations.save(invitation);
      return { organization, membership };
    });
  }
}
