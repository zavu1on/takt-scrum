import { InvitationStatuses } from './invitation-statuses.js';
import {
  InvitationEmailMismatchError,
  InvitationExpiredError,
  InvitationNotPendingError,
} from './organizations.errors.js';
import type { OrganizationRoles } from './organization-roles.js';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** The stored proof of a token: its hash for the lookup and the nonce that makes it computable. */
export interface TokenSeal {
  hash: string;
  nonce: string;
}

export interface InvitationState {
  id: string;
  organizationId: string;
  email: string;
  role: OrganizationRoles;
  status: InvitationStatuses;
  tokenHash: string;
  tokenNonce: string;
  invitedBy: string;
  sentAt: Date;
  expiresAt: Date;
  respondedAt: Date | null;
}

export interface SendInvitationInput {
  id: string;
  organizationId: string;
  email: string;
  role: OrganizationRoles;
  invitedBy: string;
}

/**
 * An invitation of an email address to an organization.
 * A stored `pending` status is not final: after `expiresAt` the invitation counts as expired,
 * so every action asks `statusAt(now)` instead of reading `status`.
 */
export class Invitation {
  private constructor(private readonly state: InvitationState) {}

  /** A new pending invitation that expires 7 days after `now`. */
  static send(input: SendInvitationInput, seal: TokenSeal, now: Date): Invitation {
    return new Invitation({
      ...input,
      email: input.email.trim().toLowerCase(),
      status: InvitationStatuses.Pending,
      tokenHash: seal.hash,
      tokenNonce: seal.nonce,
      sentAt: now,
      expiresAt: new Date(now.getTime() + INVITATION_TTL_MS),
      respondedAt: null,
    });
  }

  /** Restores a stored invitation without checks. */
  static restore(state: InvitationState): Invitation {
    return new Invitation({ ...state });
  }

  get id() {
    return this.state.id;
  }
  get organizationId() {
    return this.state.organizationId;
  }
  get email() {
    return this.state.email;
  }
  get role() {
    return this.state.role;
  }
  /** The stored status. It may be `pending` after the expiry time: use `statusAt`. */
  get status() {
    return this.state.status;
  }
  get tokenHash() {
    return this.state.tokenHash;
  }
  get tokenNonce() {
    return this.state.tokenNonce;
  }
  get invitedBy() {
    return this.state.invitedBy;
  }
  get sentAt() {
    return this.state.sentAt;
  }
  get expiresAt() {
    return this.state.expiresAt;
  }
  get respondedAt() {
    return this.state.respondedAt;
  }

  /** @returns the status the invitation has at `now`: a pending one past its term is `expired` */
  statusAt(now: Date): InvitationStatuses {
    const { status, expiresAt } = this.state;
    if (status === InvitationStatuses.Pending && now >= expiresAt) {
      return InvitationStatuses.Expired;
    }
    return status;
  }

  /** Stores the `expired` status of a pending invitation whose term is over. Otherwise does nothing. */
  expire(now: Date): void {
    if (this.statusAt(now) === InvitationStatuses.Expired) {
      this.state.status = InvitationStatuses.Expired;
    }
  }

  /**
   * @throws InvitationExpiredError the term is over
   * @throws InvitationNotPendingError the invitation is already answered or revoked
   * @throws InvitationEmailMismatchError `email` is not the invited address
   */
  accept(email: string, now: Date): void {
    this.respond(email, now, InvitationStatuses.Accepted);
  }

  /** @throws the same errors as `accept` */
  decline(email: string, now: Date): void {
    this.respond(email, now, InvitationStatuses.Declined);
  }

  /** @throws InvitationNotPendingError when the invitation is not pending at `now` */
  revoke(now: Date): void {
    if (this.statusAt(now) !== InvitationStatuses.Pending) {
      throw new InvitationNotPendingError('Only a pending invitation can be revoked');
    }
    this.state.status = InvitationStatuses.Revoked;
    this.state.respondedAt = now;
  }

  /**
   * Sends the invitation again with a new token and a new 7 day term.
   * @throws InvitationNotPendingError when the invitation is revoked, accepted or declined
   */
  reissue(seal: TokenSeal, now: Date): void {
    const status = this.statusAt(now);
    if (status !== InvitationStatuses.Pending && status !== InvitationStatuses.Expired) {
      throw new InvitationNotPendingError('Only a pending or expired invitation can be sent again');
    }
    this.state.status = InvitationStatuses.Pending;
    this.state.tokenHash = seal.hash;
    this.state.tokenNonce = seal.nonce;
    this.state.sentAt = now;
    this.state.expiresAt = new Date(now.getTime() + INVITATION_TTL_MS);
    this.state.respondedAt = null;
  }

  private respond(email: string, now: Date, next: InvitationStatuses): void {
    const status = this.statusAt(now);
    if (status === InvitationStatuses.Expired) {
      throw new InvitationExpiredError('The invitation has expired');
    }
    if (status !== InvitationStatuses.Pending) {
      throw new InvitationNotPendingError('The invitation is not pending');
    }
    if (email.trim().toLowerCase() !== this.state.email) {
      throw new InvitationEmailMismatchError('The invitation was sent to another email');
    }
    this.state.status = next;
    this.state.respondedAt = now;
  }
}
