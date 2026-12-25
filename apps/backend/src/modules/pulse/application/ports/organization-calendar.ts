import type { WorkingCalendar } from '../../../../shared/domain/working-calendar.js';

/** Time zone and working days of an organization. */
export abstract class OrganizationCalendar {
  abstract of(organizationId: string, membershipId: string): Promise<WorkingCalendar>;
}
