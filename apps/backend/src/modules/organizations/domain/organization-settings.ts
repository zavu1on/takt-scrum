import { WorkingDays } from '../../../shared/domain/working-days.js';

/** Settings that the team works by. */
export class OrganizationSettings {
  constructor(
    readonly timezone: string,
    readonly workingDays: WorkingDays,
    readonly membersCanCreateProjects: boolean,
  ) {}

  /** Monday to Friday, and members can create projects. */
  static initial(timezone: string): OrganizationSettings {
    return new OrganizationSettings(timezone, WorkingDays.default(), true);
  }
}
