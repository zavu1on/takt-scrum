import { ProjectCreationForbiddenError } from './projects.errors.js';

/** Organization role of the creator. The projects context keeps its own copy to stay independent. */
export enum CreatorOrganizationRoles {
  Owner = 'owner',
  Admin = 'admin',
  Member = 'member',
}

/** A member of the organization who is allowed to create a project. */
export class ProjectCreator {
  private constructor(readonly membershipId: string) {}

  /**
   * Owner and Admin always may create projects. A Member may only when the organization allows it.
   * @throws ProjectCreationForbiddenError when a Member is not allowed to create projects
   */
  static of(
    membershipId: string,
    organizationRole: CreatorOrganizationRoles,
    membersCanCreateProjects: boolean,
  ): ProjectCreator {
    if (organizationRole === CreatorOrganizationRoles.Member && !membersCanCreateProjects) {
      throw new ProjectCreationForbiddenError(
        'Members cannot create projects in this organization',
      );
    }
    return new ProjectCreator(membershipId);
  }
}
