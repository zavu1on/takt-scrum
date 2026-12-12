import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { Clock } from '../ports/clock.js';
import { InvitationRepository } from '../ports/invitation.repository.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { UserDirectory } from '../ports/user-directory.js';
import { loadInvitationOf } from './load-invitation.js';
import { asMember } from './organization-as-member.js';
import type { InvitationCommand } from './resend-invitation.use-case.js';
import { type SentInvitationView, toSentInvitationViews } from './sent-invitation-view.js';

/** An Owner or an Admin revokes a pending invitation. Its link stops working. */
@Injectable()
export class RevokeInvitationUseCase {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly invitations: InvitationRepository,
    private readonly users: UserDirectory,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws OrganizationNotFoundError
   * @throws InvitationNotFoundError when the invitation is unknown or belongs to another organization
   * @throws InvitationNotPendingError when the invitation is not pending
   */
  execute(command: InvitationCommand): Promise<SentInvitationView> {
    const now = this.clock.now();
    return this.unitOfWork.run(async () => {
      const { organization } = asMember(
        await this.organizations.findByIdForUpdate(command.organizationId),
        command.membershipId,
      );
      const invitation = await loadInvitationOf(
        this.invitations,
        organization.id,
        command.invitationId,
      );
      invitation.revoke(now);
      await this.invitations.save(invitation);
      const [view] = await toSentInvitationViews([invitation], this.users, now);
      return view!;
    });
  }
}
