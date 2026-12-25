import type { CheckInUser } from './check-in-users.js';

/** The member whose projects are read. */
export interface CheckInActor {
  organizationId: string;
  membershipId: string;
  organizationRole: 'owner' | 'admin' | 'member';
}

/** Projects of the projects context. */
export abstract class CheckInProjects {
  /** @returns the not archived projects in the order of the project list of the member */
  abstract listVisible(actor: CheckInActor): Promise<{ id: string; key: string }[]>;

  /** @returns true when the member has the `check_in` permission in the project */
  abstract canCheckIn(actor: CheckInActor, projectKey: string): Promise<boolean>;

  /**
   * @returns the explicit members of the project with the `check_in` permission, by name. They are
   *   the people who are expected to check in.
   */
  abstract listExpected(
    actor: Pick<CheckInActor, 'organizationId' | 'membershipId'>,
    projectKey: string,
  ): Promise<CheckInUser[]>;
}
