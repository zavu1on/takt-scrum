import { Injectable } from '@nestjs/common';
import { DepartAllOrganizationsUseCase } from '../../organizations/application/use-cases/depart-all-organizations.use-case.js';
import { FindBlockingOwnershipsUseCase } from '../../organizations/application/use-cases/find-blocking-ownerships.use-case.js';
import {
  type BlockingOrganization,
  OrganizationMemberships,
} from '../application/ports/organization-memberships.js';

/** Reaches the organizations context only through its exported use cases. */
@Injectable()
export class OrganizationsMembershipsAdapter extends OrganizationMemberships {
  constructor(
    private readonly findBlocking: FindBlockingOwnershipsUseCase,
    private readonly departAllOrganizations: DepartAllOrganizationsUseCase,
  ) {
    super();
  }

  findBlockingOwnerships(userId: string): Promise<BlockingOrganization[]> {
    return this.findBlocking.execute({ userId });
  }

  departAll(userId: string, now: Date): Promise<void> {
    return this.departAllOrganizations.execute({ userId, now });
  }
}
