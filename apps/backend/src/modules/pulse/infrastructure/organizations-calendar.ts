import { Injectable } from '@nestjs/common';
import { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { ListOrganizationSettingsUseCase } from '../../organizations/application/use-cases/list-organization-settings.use-case.js';
import { GetOrganizationUseCase } from '../../organizations/application/use-cases/get-organization.use-case.js';
import type { OrganizationSettings } from '../../organizations/domain/organization-settings.js';
import { OrganizationCalendar } from '../application/ports/organization-calendar.js';

/** Reads the time zone and the working days through the organizations context. */
@Injectable()
export class OrganizationsCalendar extends OrganizationCalendar {
  constructor(
    private readonly getOrganization: GetOrganizationUseCase,
    private readonly listSettings: ListOrganizationSettingsUseCase,
  ) {
    super();
  }

  async of(organizationId: string, membershipId: string): Promise<WorkingCalendar> {
    const { organization } = await this.getOrganization.execute({ organizationId, membershipId });
    return calendarOf(organization.settings);
  }

  async ofAll(organizationIds: readonly string[]): Promise<Map<string, WorkingCalendar>> {
    const organizations = await this.listSettings.execute({ organizationIds });
    return new Map(
      organizations.map(({ organizationId, settings }) => [organizationId, calendarOf(settings)]),
    );
  }
}

function calendarOf({ timezone, workingDays }: OrganizationSettings): WorkingCalendar {
  return new WorkingCalendar(timezone, workingDays);
}
