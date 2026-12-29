import { WorkingCalendar } from '../../../shared/domain/working-calendar.js';
import { WorkingDays } from '../../../shared/domain/working-days.js';
import { OrganizationCalendar } from '../application/ports/organization-calendar.js';

/** The same calendar for every organization, from Monday to Friday. */
export class InMemoryOrganizationCalendar extends OrganizationCalendar {
  constructor(private readonly timeZone: string) {
    super();
  }

  of(): Promise<WorkingCalendar> {
    return Promise.resolve(new WorkingCalendar(this.timeZone, WorkingDays.default()));
  }
}
