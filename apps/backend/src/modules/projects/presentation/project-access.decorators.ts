import {
  SetMetadata,
  UseGuards,
  applyDecorators,
  createParamDecorator,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { OrganizationAccessGuard } from '../../organizations/presentation/organization-access.guard.js';
import type { ResolvedProjectAccess } from '../application/use-cases/resolve-project-access.use-case.js';
import type { ProjectPermissions } from '../domain/project-access.js';
import { ProjectAccessGuard } from './project-access.guard.js';

export const REQUIRED_PROJECT_PERMISSION_KEY = 'project:required-permission';

/** The project and the access that the guard resolved. It is set by `ProjectAccessGuard`. */
export type RequestWithProjectAccess = Request & { projectAccess?: ResolvedProjectAccess };

/**
 * Checks the organization of `:orgId`, then the project of `:projectKey`, then the permission.
 * The order is fixed, so an unknown project always answers 404 before any role check.
 */
export const ProjectRoute = () =>
  applyDecorators(UseGuards(OrganizationAccessGuard, ProjectAccessGuard));

/** Sets the permission that the route needs. A route without it needs `view`. */
export const RequireProjectPermission = (permission: ProjectPermissions) =>
  SetMetadata(REQUIRED_PROJECT_PERMISSION_KEY, permission);

/** Injects the project and the access of the user that `@ProjectRoute()` resolved. */
export const CurrentProjectAccess = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const resolved = ctx.switchToHttp().getRequest<RequestWithProjectAccess>().projectAccess;
    if (resolved === undefined) {
      throw new Error('@CurrentProjectAccess() was used on a route without @ProjectRoute()');
    }
    return resolved;
  },
);
