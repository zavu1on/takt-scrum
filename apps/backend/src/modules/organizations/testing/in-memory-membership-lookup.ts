import { type ActiveMembership, MembershipLookup } from '../application/ports/membership-lookup.js';
import type { Organization } from '../domain/organization.js';

/** Fake of the membership lookup port. It reads the organizations that a test adds. */
export class InMemoryMembershipLookup extends MembershipLookup {
  private readonly organizations: Organization[] = [];

  add(organization: Organization): void {
    this.organizations.push(organization);
  }

  findActive(organizationId: string, userId: string): Promise<ActiveMembership | null> {
    const organization = this.organizations.find((org) => org.id === organizationId);
    const membership =
      organization === undefined || organization.deletedAt !== null
        ? undefined
        : organization.membershipOf(userId);
    return Promise.resolve(
      membership === undefined
        ? null
        : { organizationId, membershipId: membership.id, role: membership.role },
    );
  }
}
