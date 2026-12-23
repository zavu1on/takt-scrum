import { type VisibleProject, VisibleProjects } from '../application/ports/visible-projects.js';

/** Fake of the visible projects that returns them in the order they were given. */
export class InMemoryVisibleProjects extends VisibleProjects {
  private readonly lists = new Map<string, VisibleProject[]>();

  /** Test helper: the projects that the member sees, already in list order. */
  setList(organizationId: string, membershipId: string, projects: VisibleProject[]): void {
    this.lists.set(`${organizationId}/${membershipId}`, projects);
  }

  listFor(organizationId: string, membershipId: string): Promise<VisibleProject[]> {
    return Promise.resolve(this.lists.get(`${organizationId}/${membershipId}`) ?? []);
  }
}
