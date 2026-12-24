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
}
