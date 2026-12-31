import { Inject, Injectable, Logger } from '@nestjs/common';
import { AUTH } from '../../../auth/auth.constants.js';
import type { Auth } from '../../../auth/create-auth.js';
import { MembershipLookup } from '../../organizations/application/ports/membership-lookup.js';
import { ResolveProjectAccessUseCase } from '../../projects/application/use-cases/resolve-project-access.use-case.js';
import {
  type AccessOrganizationRoles,
  ProjectPermissions,
} from '../../projects/domain/project-access.js';
import { ProjectNotFoundError } from '../../projects/domain/projects.errors.js';
import { type StreamViewer, ViewerAccess } from '../application/ports/viewer-access.js';

/** Repeats the checks of the guards of a project route for a stream that is already open. */
@Injectable()
export class AuthViewerAccess extends ViewerAccess {
  private readonly logger = new Logger(AuthViewerAccess.name);

  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    private readonly memberships: MembershipLookup,
    private readonly resolveAccess: ResolveProjectAccessUseCase,
  ) {
    super();
  }

  override async canView(viewer: StreamViewer): Promise<boolean> {
    try {
      return await this.check(viewer);
    } catch (error) {
      if (error instanceof ProjectNotFoundError) return false;
      this.logger.error(
        `The access check of a stream of the project ${viewer.projectId} failed`,
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  private async check(viewer: StreamViewer): Promise<boolean> {
    const session = await this.auth.api.getSession({
      headers: viewer.headers,
      // Without it an open tab would keep its session alive for ever.
      query: { disableRefresh: true },
    });
    if (session === null) return false;
    const membership = await this.memberships.findActive(viewer.organizationId, session.user.id);
    if (membership === null) return false;
    const { project, access } = await this.resolveAccess.execute({
      organizationId: membership.organizationId,
      membershipId: membership.membershipId,
      // The organization roles and their copy in the projects context hold the same values.
      organizationRole: membership.role as string as AccessOrganizationRoles,
      key: viewer.projectKey,
    });
    return project.id === viewer.projectId && access.can(ProjectPermissions.View);
  }
}
