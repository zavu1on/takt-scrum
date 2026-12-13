/** One row of the project list, as the member sees it. */
export interface ProjectListItem {
  id: string;
  key: string;
  name: string;
  description: string | null;
  sprintLength: number;
  createdAt: Date;
  archivedAt: Date | null;
  isFavorite: boolean;
  lastOpenedAt: Date | null;
}

/** Read model of the project list of an organization. */
export abstract class ProjectListQuery {
  /**
   * @param organizationId the organization whose projects are listed
   * @param membershipId the member whose personal marks are shown
   * @returns all projects of the organization, the latest opened by the member first,
   * unopened ones last from the newest
   */
  abstract listForMember(organizationId: string, membershipId: string): Promise<ProjectListItem[]>;
}
