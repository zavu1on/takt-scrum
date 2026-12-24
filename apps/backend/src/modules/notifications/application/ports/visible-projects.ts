/** A project whose notifications the member can see. */
export interface VisibleProject {
  id: string;
  key: string;
}

/** The projects of an organization that are open to a member outside of the project page. */
export abstract class VisibleProjects {
  abstract listFor(organizationId: string, membershipId: string): Promise<VisibleProject[]>;
}
