import { Injectable } from '@nestjs/common';
import { GetOrganizationUseCase } from '../../organizations/application/use-cases/get-organization.use-case.js';
import { OrganizationTimeZone } from '../application/ports/organization-time-zone.js';

/** Reads the time zone of an organization through the organizations context. */
@Injectable()
export class OrganizationsTimeZone extends OrganizationTimeZone {
  constructor(private readonly getOrganization: GetOrganizationUseCase) {
    super();
  }

  async of(organizationId: string, membershipId: string): Promise<string> {
    const { organization } = await this.getOrganization.execute({ organizationId, membershipId });
    return organization.settings.timezone;
  }
}
