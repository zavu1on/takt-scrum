import { Injectable } from '@nestjs/common';
import type { Membership } from '../../domain/membership.js';
import type { Organization } from '../../domain/organization.js';
import { OrganizationRepository } from '../ports/organization.repository.js';

export interface MyOrganization {
  organization: Organization;
  membership: Membership;
}

/** Lists the organizations of a user, the most recently opened first. */
@Injectable()
export class ListMyOrganizationsUseCase {
  constructor(private readonly organizations: OrganizationRepository) {}

  async execute(command: { userId: string }): Promise<MyOrganization[]> {
    const found = await this.organizations.findActiveByMember(command.userId);
    const mine = found.flatMap((organization) => {
      const membership = organization.membershipOf(command.userId);
      return membership === undefined ? [] : [{ organization, membership }];
    });
    return mine.toSorted(compareByVisitThenName);
  }
}

function compareByVisitThenName(a: MyOrganization, b: MyOrganization): number {
  const visitedA = a.membership.lastVisitedAt?.getTime() ?? Number.NEGATIVE_INFINITY;
  const visitedB = b.membership.lastVisitedAt?.getTime() ?? Number.NEGATIVE_INFINITY;
  if (visitedA !== visitedB) return visitedB > visitedA ? 1 : -1;
  return a.organization.name.value.localeCompare(b.organization.name.value);
}
