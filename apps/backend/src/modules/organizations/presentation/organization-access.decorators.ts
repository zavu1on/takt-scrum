import {
  SetMetadata,
  UseGuards,
  applyDecorators,
  createParamDecorator,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import type { ActiveMembership } from '../application/ports/membership-lookup.js';
import type { OrganizationRoles } from '../domain/organization-roles.js';
import { OrganizationAccessGuard } from './organization-access.guard.js';

export const REQUIRED_ROLES_KEY = 'organization:required-roles';

/** The membership that the guard found. It is set on the request by `OrganizationAccessGuard`. */
export type RequestWithMembership = Request & { organizationMembership?: ActiveMembership };

/** Checks that the user is an active member of the organization in `:orgId`. */
export const OrganizationRoute = () => applyDecorators(UseGuards(OrganizationAccessGuard));

/** Allows only the listed roles. Needs `@OrganizationRoute()` on the controller. */
export const RequireRoles = (...roles: OrganizationRoles[]) =>
  SetMetadata(REQUIRED_ROLES_KEY, roles);

/** Injects the membership of the user in the organization of the route. */
export const CurrentMembership = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const membership = ctx.switchToHttp().getRequest<RequestWithMembership>().organizationMembership;
  if (membership === undefined) {
    throw new Error('@CurrentMembership() was used on a route without @OrganizationRoute()');
  }
  return membership;
});
