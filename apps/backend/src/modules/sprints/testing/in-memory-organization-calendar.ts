import { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import type { WorkingDays } from '../../../shared/domain/working-days.js';
import { OrganizationCalendar } from '../application/ports/organization-calendar.js';

/** One calendar for every organization of a test. */
export class InMemoryOrganizationCalendar extends OrganizationCalendar {
  private readonly calendar: WorkingCalendar;

  constructor(timeZone: string, workingDays: WorkingDays) {
    super();
    this.calendar = new WorkingCalendar(timeZone, workingDays);
  }

  of(): Promise<WorkingCalendar> {
    return Promise.resolve(this.calendar);
  }
}
