import type { Invitation } from '../../domain/invitation.js';

/** Storage of `Invitation` aggregates. */
export abstract class InvitationRepository {
  abstract findById(id: string): Promise<Invitation | null>;

  /** @param tokenHash value of `InvitationTokens.hash` */
  abstract findByTokenHash(tokenHash: string): Promise<Invitation | null>;

  /**
   * @returns the invitations of the organization whose stored status is `pending` for the emails,
   * including those whose term is over but are not yet stored as expired
   */
  abstract findPendingByEmails(
    organizationId: string,
    emails: readonly string[],
  ): Promise<Invitation[]>;

  /**
   * @param email lowercased address
   * @returns the invitations of all organizations whose stored status is `pending` for the email,
   * including those whose term is over but are not yet stored as expired
   */
  abstract findPendingByEmail(email: string): Promise<Invitation[]>;

  /** @returns the invitations of the organization except accepted ones, newest first */
  abstract listByOrganization(organizationId: string): Promise<Invitation[]>;

  /**
   * Stores the `expired` status of every pending invitation whose term is over at `now`,
   * in all organizations. One conditional update, so a parallel answer is not overwritten.
   */
  abstract expireOverdue(now: Date): Promise<void>;

  /**
   * Inserts or updates the invitation.
   * @throws AlreadyInvitedError when the organization already has a pending invitation for the email
   */
  abstract save(invitation: Invitation): Promise<void>;

  /**
   * Saves the invitations in the given order, so expired ones are stored before new ones are inserted.
   * @throws AlreadyInvitedError like `save`, with the email of the clash
   */
  abstract saveAll(invitations: readonly Invitation[]): Promise<void>;
}
