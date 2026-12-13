/** Organization settings that decide who may create a project. */
export abstract class ProjectCreationSettings {
  /**
   * @param organizationId the organization of the new project
   * @param membershipId the active membership of the acting member
   * @returns whether the organization lets its Members create projects
   */
  abstract membersCanCreateProjects(organizationId: string, membershipId: string): Promise<boolean>;
}
