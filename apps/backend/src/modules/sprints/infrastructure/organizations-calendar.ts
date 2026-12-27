import { Injectable } from '@nestjs/common';
import { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { GetOrganizationUseCase } from '../../organizations/application/use-cases/get-organization.use-case.js';
import { OrganizationCalendar } from '../application/ports/organization-calendar.js';

/** Reads the time zone and the working days through the organizations context. */
@Injectable()
export class OrganizationsCalendar extends OrganizationCalendar {
  constructor(private readonly getOrganization: GetOrganizationUseCase) {
    super();
  }

  async of(organizationId: string, membershipId: string): Promise<WorkingCalendar> {
    const { organization } = await this.getOrganization.execute({ organizationId, membershipId });
    const { timezone, workingDays } = organization.settings;
    return new WorkingCalendar(timezone, workingDays);
  }
}
