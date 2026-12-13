import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { type ActiveMembership, MembershipLookup } from '../application/ports/membership-lookup.js';
import type { OrganizationRoles } from '../domain/organization-roles.js';

@Injectable()
export class PrismaMembershipLookup extends MembershipLookup {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  /** One query: the membership must be active and its organization must not be deleted. */
  async findActive(organizationId: string, userId: string): Promise<ActiveMembership | null> {
    const row = await this.prisma.db.membership.findFirst({
      where: { organizationId, userId, status: 'active', organization: { deletedAt: null } },
      select: { id: true, role: true },
    });
    return row === null
      ? null
      : { organizationId, membershipId: row.id, role: row.role as OrganizationRoles };
  }
}
