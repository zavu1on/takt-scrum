import { Injectable } from '@nestjs/common';
import { ListProjectMembersWithPermissionUseCase } from '../../projects/application/use-cases/list-project-members-with-permission.use-case.js';
import { ListVisibleProjectsUseCase } from '../../projects/application/use-cases/list-visible-projects.use-case.js';
import { ResolveProjectAccessUseCase } from '../../projects/application/use-cases/resolve-project-access.use-case.js';
import {
  type AccessOrganizationRoles,
  ProjectPermissions,
} from '../../projects/domain/project-access.js';
import { type CheckInActor, CheckInProjects } from '../application/ports/check-in-projects.js';

/** Reads the projects and the rights of a member through the projects context. */
@Injectable()
export class ProjectsCheckInProjects extends CheckInProjects {
  constructor(
    private readonly list: ListVisibleProjectsUseCase,
    private readonly resolveAccess: ResolveProjectAccessUseCase,
    private readonly listMembers: ListProjectMembersWithPermissionUseCase,
  ) {
    super();
  }

  listVisible({ organizationId, membershipId }: CheckInActor) {
    return this.list.execute({ organizationId, membershipId });
  }

  async listExpected(
    { organizationId, membershipId }: Pick<CheckInActor, 'organizationId' | 'membershipId'>,
    projectKey: string,
  ) {
    const members = await this.listMembers.execute({
      organizationId,
      actorMembershipId: membershipId,
      projectKey,
      permission: ProjectPermissions.CheckIn,
    });
    return members.map(({ info }) => ({
      userId: info.userId,
      name: info.name,
      avatarUrl: info.avatarUrl,
    }));
  }

  async canCheckIn(actor: CheckInActor, projectKey: string): Promise<boolean> {
    const { access } = await this.resolveAccess.execute({
      organizationId: actor.organizationId,
      membershipId: actor.membershipId,
      // The organization roles and their copy in the projects context hold the same values.
      organizationRole: actor.organizationRole as AccessOrganizationRoles,
      key: projectKey,
    });
    return access.can(ProjectPermissions.CheckIn);
  }
}
