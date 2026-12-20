import { OrganizationTimeZone } from '../application/ports/organization-time-zone.js';

/** Fake of the time zone port: every organization has the same zone. */
export class InMemoryOrganizationTimeZone extends OrganizationTimeZone {
  constructor(private readonly timeZone: string) {
    super();
  }

  of(): Promise<string> {
    return Promise.resolve(this.timeZone);
  }
}
