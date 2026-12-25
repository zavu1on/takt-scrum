import type { WorkingCalendar } from '../../../../shared/domain/working-calendar.js';

/** Time zone and working days of an organization. */
export abstract class OrganizationCalendar {
  abstract of(organizationId: string, membershipId: string): Promise<WorkingCalendar>;

  /**
   * It does not check who asks.
   * @returns the calendars of the listed organizations by organization id; a deleted organization
   * is left out
   */
  abstract ofAll(organizationIds: readonly string[]): Promise<Map<string, WorkingCalendar>>;
}
