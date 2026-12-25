import {
  type OrganizationMemberInfo,
  OrganizationMemberDirectory,
} from '../application/ports/organization-member-directory.js';
import { AccessOrganizationRoles } from '../domain/project-access.js';

/** Fake of the directory port. It lists only the members that a test added. */
export class FakeOrganizationMemberDirectory extends OrganizationMemberDirectory {
  private readonly members: { organizationId: string; info: OrganizationMemberInfo }[] = [];

  /** Adds an active member. Only the fields that matter to a test need values. */
  add(
    organizationId: string,
    info: Partial<OrganizationMemberInfo> & { membershipId: string },
  ): OrganizationMemberInfo {
    const full: OrganizationMemberInfo = {
      userId: `user-${info.membershipId}`,
      name: info.membershipId,
      email: `${info.membershipId}@example.com`,
      avatarUrl: null,
      organizationRole: AccessOrganizationRoles.Member,
      ...info,
    };
    this.members.push({ organizationId, info: full });
    return full;
  }

  findActiveMembershipId(organizationId: string, userId: string): Promise<string | null> {
    const entry = this.members.find(
      (candidate) =>
        candidate.organizationId === organizationId && candidate.info.userId === userId,
    );
    return Promise.resolve(entry?.info.membershipId ?? null);
  }

  listAllActive(organizationId: string): Promise<OrganizationMemberInfo[]> {
    return this.listActive(organizationId);
  }

  listActive(organizationId: string): Promise<OrganizationMemberInfo[]> {
    return Promise.resolve(
      this.members.filter((entry) => entry.organizationId === organizationId).map((e) => e.info),
    );
  }
}
