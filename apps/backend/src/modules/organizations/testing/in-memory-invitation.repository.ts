import { InvitationRepository } from '../application/ports/invitation.repository.js';
import { InvitationStatuses } from '../domain/invitation-statuses.js';
import type { Invitation } from '../domain/invitation.js';
import { AlreadyInvitedError } from '../domain/organizations.errors.js';

/** Fake of the repository port for unit tests. It enforces one pending invitation per email like the index does. */
export class InMemoryInvitationRepository extends InvitationRepository {
  private readonly invitations = new Map<string, Invitation>();

  findById(id: string): Promise<Invitation | null> {
    return Promise.resolve(this.invitations.get(id) ?? null);
  }

  findByTokenHash(tokenHash: string): Promise<Invitation | null> {
    const found = [...this.invitations.values()].find((item) => item.tokenHash === tokenHash);
    return Promise.resolve(found ?? null);
  }

  findPendingByEmails(organizationId: string, emails: readonly string[]): Promise<Invitation[]> {
    return Promise.resolve(
      [...this.invitations.values()].filter(
        (item) =>
          item.organizationId === organizationId &&
          item.status === InvitationStatuses.Pending &&
          emails.includes(item.email),
      ),
    );
  }

  findPendingByEmail(email: string): Promise<Invitation[]> {
    return Promise.resolve(
      [...this.invitations.values()].filter(
        (item) => item.status === InvitationStatuses.Pending && item.email === email,
      ),
    );
  }

  listByOrganization(organizationId: string): Promise<Invitation[]> {
    return Promise.resolve(
      [...this.invitations.values()]
        .filter(
          (item) =>
            item.organizationId === organizationId && item.status !== InvitationStatuses.Accepted,
        )
        .sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime()),
    );
  }

  expireOverdue(now: Date): Promise<void> {
    for (const invitation of this.invitations.values()) invitation.expire(now);
    return Promise.resolve();
  }

  save(invitation: Invitation): Promise<void> {
    const clash =
      invitation.status === InvitationStatuses.Pending &&
      [...this.invitations.values()].some(
        (other) =>
          other.id !== invitation.id &&
          other.organizationId === invitation.organizationId &&
          other.email === invitation.email &&
          other.status === InvitationStatuses.Pending,
      );
    if (clash) return Promise.reject(new AlreadyInvitedError([invitation.email]));
    this.invitations.set(invitation.id, invitation);
    return Promise.resolve();
  }

  async saveAll(invitations: readonly Invitation[]): Promise<void> {
    for (const invitation of invitations) await this.save(invitation);
  }

  /** Every stored invitation, for assertions. */
  all(): Invitation[] {
    return [...this.invitations.values()];
  }
}
