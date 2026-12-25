import { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import type { WorkingDays } from '../../../shared/domain/working-days.js';
import { OrganizationCalendar } from '../application/ports/organization-calendar.js';

/** The same calendar for every organization, unless a test sets another time zone. */
export class InMemoryOrganizationCalendar extends OrganizationCalendar {
  private readonly calendar: WorkingCalendar;
  private readonly others = new Map<string, WorkingCalendar>();

  constructor(
    timeZone: string,
    private readonly workingDays: WorkingDays,
  ) {
    super();
    this.calendar = new WorkingCalendar(timeZone, workingDays);
  }

  set(organizationId: string, timeZone: string): void {
    this.others.set(organizationId, new WorkingCalendar(timeZone, this.workingDays));
  }

  async of(organizationId: string): Promise<WorkingCalendar> {
    return this.others.get(organizationId) ?? this.calendar;
  }

  async ofAll(organizationIds: readonly string[]): Promise<Map<string, WorkingCalendar>> {
    const found = organizationIds.map(async (id) => [id, await this.of(id)] as const);
    return new Map(await Promise.all(found));
  }
}
