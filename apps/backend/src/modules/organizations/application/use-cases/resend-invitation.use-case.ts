import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { Clock } from '../ports/clock.js';
import { InvitationLinks } from '../ports/invitation-links.js';
import { type InvitationMail, InvitationMailer } from '../ports/invitation-mailer.js';
import { InvitationRepository } from '../ports/invitation.repository.js';
import { InvitationTokens } from '../ports/invitation-tokens.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { UserDirectory } from '../ports/user-directory.js';
import { loadInvitationOf } from './load-invitation.js';
import { asMember } from './organization-as-member.js';
import { type SentInvitationView, toSentInvitationViews } from './sent-invitation-view.js';

export interface InvitationCommand {
  organizationId: string;
  /** Membership of the acting member. */
  membershipId: string;
  invitationId: string;
}

/** An Owner or an Admin sends a pending or expired invitation again with a new token. */
@Injectable()
export class ResendInvitationUseCase {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly invitations: InvitationRepository,
    private readonly users: UserDirectory,
    private readonly tokens: InvitationTokens,
    private readonly links: InvitationLinks,
    private readonly mailer: InvitationMailer,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws OrganizationNotFoundError
   * @throws InvitationNotFoundError when the invitation is unknown or belongs to another organization
   * @throws InvitationNotPendingError when the invitation is revoked, accepted or declined
   */
  async execute(command: InvitationCommand): Promise<SentInvitationView> {
    const now = this.clock.now();
    const { view, mail } = await this.unitOfWork.run(async () => {
      const { organization, membership } = asMember(
        await this.organizations.findByIdForUpdate(command.organizationId),
        command.membershipId,
      );
      const invitation = await loadInvitationOf(
        this.invitations,
        organization.id,
        command.invitationId,
      );
      const issued = this.tokens.issue(invitation.id);
      invitation.reissue({ hash: issued.hash, nonce: issued.nonce }, now);
      await this.invitations.save(invitation);

      const [sender] = await this.users.findByIds([membership.userId]);
      const recipient = await this.users.findByEmail(invitation.email);
      const mail: InvitationMail = {
        to: invitation.email,
        inviterName: sender?.name ?? '',
        organizationName: organization.name.value,
        url: this.links.linkFor(issued.token),
        locale: (recipient ?? sender)?.locale ?? 'ru',
      };
      const [view] = await toSentInvitationViews([invitation], this.users, now);
      return { view: view!, mail };
    });
    // The mail goes out after the commit, so a failed mail does not undo the new token.
    await this.mailer.send(mail);
    return view;
  }
}
