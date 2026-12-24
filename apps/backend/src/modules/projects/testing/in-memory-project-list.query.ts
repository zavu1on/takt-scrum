import { type ProjectListItem, ProjectListQuery } from '../application/ports/project-list.query.js';

/** Fake of the project list that returns the items of a member in the order they were given. */
export class InMemoryProjectListQuery extends ProjectListQuery {
  private readonly lists = new Map<string, ProjectListItem[]>();

  /** Test helper: the list that the member sees, already in list order. */
  setList(organizationId: string, membershipId: string, items: ProjectListItem[]): void {
    this.lists.set(`${organizationId}/${membershipId}`, items);
  }

  listForMember(organizationId: string, membershipId: string): Promise<ProjectListItem[]> {
    return Promise.resolve(this.lists.get(`${organizationId}/${membershipId}`) ?? []);
  }
}
