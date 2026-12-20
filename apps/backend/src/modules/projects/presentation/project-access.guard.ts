import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type RequestWithMembership } from '../../organizations/presentation/organization-access.decorators.js';
import { ResolveProjectAccessUseCase } from '../application/use-cases/resolve-project-access.use-case.js';
import { ProjectPermissions } from '../domain/project-access.js';
import { ProjectPermissionDeniedError } from '../domain/projects.errors.js';
import { toAccessOrganizationRole } from './access-organization-role.js';
import {
  REQUIRED_PROJECT_PERMISSION_KEY,
  type RequestWithProjectAccess,
} from './project-access.decorators.js';
import { parseProjectKeyParam } from './project-key-param.js';

/**
 * Resolves the project of `:projectKey` and the access of the user to it.
 * It runs after `OrganizationAccessGuard`, which sets the membership.
 */
@Injectable()
export class ProjectAccessGuard implements CanActivate {
  constructor(
    private readonly resolveAccess: ResolveProjectAccessUseCase,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<
        RequestWithMembership & RequestWithProjectAccess & { params: { projectKey?: string } }
      >();
    const membership = request.organizationMembership;
    if (membership === undefined) {
      throw new Error('ProjectAccessGuard needs OrganizationAccessGuard to run first');
    }

    const resolved = await this.resolveAccess.execute({
      organizationId: membership.organizationId,
      membershipId: membership.membershipId,
      organizationRole: toAccessOrganizationRole(membership.role),
      key: parseProjectKeyParam(request.params.projectKey ?? ''),
    });

    const required =
      this.reflector.getAllAndOverride<ProjectPermissions | undefined>(
        REQUIRED_PROJECT_PERMISSION_KEY,
        [context.getHandler(), context.getClass()],
      ) ?? ProjectPermissions.View;
    if (!resolved.access.can(required)) {
      throw new ProjectPermissionDeniedError('Your role in the project does not allow this action');
    }

    request.projectAccess = resolved;
    return true;
  }
}
