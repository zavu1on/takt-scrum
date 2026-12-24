/** A project whose sprints the member can see on the organization home. */
export interface VisibleProject {
  id: string;
  key: string;
  name: string;
}

/** The projects of an organization that the home of a member covers. */
export abstract class VisibleProjects {
  /** @returns the projects in the order of the project list of the member */
  abstract listFor(organizationId: string, membershipId: string): Promise<VisibleProject[]>;
}
