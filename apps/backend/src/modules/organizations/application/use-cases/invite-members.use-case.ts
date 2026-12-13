import { Injectable } from '@nestjs/common';
import { UnitOfWork } from '../../../../prisma/unit-of-work.js';
import { newId } from '../../../../shared/domain/id.js';
import { InvitationStatuses } from '../../domain/invitation-statuses.js';
import { Invitation } from '../../domain/invitation.js';
import { InviteeEmails } from '../../domain/invitee-emails.js';
import type { OrganizationRoles } from '../../domain/organization-roles.js';
import {
  AlreadyInvitedError,
  AlreadyMemberError,
  EmailNotVerifiedError,
} from '../../domain/organizations.errors.js';
import { Clock } from '../ports/clock.js';
import { InvitationLinks } from '../ports/invitation-links.js';
import { type InvitationMail, InvitationMailer } from '../ports/invitation-mailer.js';
import { InvitationRepository } from '../ports/invitation.repository.js';
import { InvitationTokens } from '../ports/invitation-tokens.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { type DirectoryUser, UserDirectory } from '../ports/user-directory.js';
import { asMember } from './organization-as-member.js';
import { type SentInvitationView, toSentInvitationViews } from './sent-invitation-view.js';

export interface InviteMembersCommand {
  organizationId: string;
  /** Membership of the acting member. */
  membershipId: string;
  emails: readonly string[];
  /** `admin` or `member`. */
  role: OrganizationRoles;
}

/** An Owner or an Admin with a confirmed email invites up to 20 addresses at once. */
@Injectable()
export class InviteMembersUseCase {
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
   * @returns the created invitations in the order of the addresses
   * @throws OrganizationNotFoundError
   * @throws EmailNotVerifiedError when the inviter has not confirmed their email
   * @throws InvalidInviteeEmailsError when the list has no address or more than 20 different ones
   * @throws AlreadyMemberError when an address belongs to an active member
   * @throws AlreadyInvitedError when an address has a pending invitation
   */
  async execute(command: InviteMembersCommand): Promise<SentInvitationView[]> {
    const now = this.clock.now();
    const { views, mails } = await this.unitOfWork.run(() => this.invite(command, now));
    // Mails go out after the commit: a failed mail must not roll the invitations back.
    for (const mail of mails) await this.mailer.send(mail);
    return views;
  }

  private async invite(command: InviteMembersCommand, now: Date) {
    const { organization, membership } = asMember(
      await this.organizations.findByIdForUpdate(command.organizationId),
      command.membershipId,
    );
    const [inviter] = await this.users.findByIds([membership.userId]);
    if (inviter === undefined || !inviter.emailVerified) {
      throw new EmailNotVerifiedError('Confirm your email to invite members');
    }
    const emails = InviteeEmails.create(command.emails).values;

    const recipients = new Map<string, DirectoryUser>();
    for (const email of emails) {
      const user = await this.users.findByEmail(email);
      if (user !== null) recipients.set(email, user);
    }
    const members = emails.filter((email) => {
      const user = recipients.get(email);
      return user !== undefined && organization.membershipOf(user.id) !== undefined;
    });
    if (members.length > 0) throw new AlreadyMemberError(members);

    const stored = await this.invitations.findPendingByEmails(organization.id, emails);
    for (const old of stored) old.expire(now);
    const blocking = stored.filter((old) => old.status === InvitationStatuses.Pending);
    if (blocking.length > 0) throw new AlreadyInvitedError(blocking.map((old) => old.email));
    // Expired records are stored before the inserts, so the index of pending invitations is free.
    await this.invitations.saveAll(stored);

    const created: Invitation[] = [];
    const mails: InvitationMail[] = [];
    for (const email of emails) {
      const id = newId();
      const issued = this.tokens.issue(id);
      created.push(
        Invitation.send(
          {
            id,
            organizationId: organization.id,
            email,
            role: command.role,
            invitedBy: inviter.id,
          },
          { hash: issued.hash, nonce: issued.nonce },
          now,
        ),
      );
      mails.push({
        to: email,
        inviterName: inviter.name,
        organizationName: organization.name.value,
        url: this.links.linkFor(issued.token),
        locale: (recipients.get(email) ?? inviter).locale,
      });
    }
    await this.invitations.saveAll(created);
    return { views: await toSentInvitationViews(created, this.users, now), mails };
  }
}
