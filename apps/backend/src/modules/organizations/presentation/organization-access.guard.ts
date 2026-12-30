import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PinoLogger } from 'nestjs-pino';
import type { RequestWithSession } from '../../../auth/current-user.decorator.js';
import { MembershipLookup } from '../application/ports/membership-lookup.js';
import type { OrganizationRoles } from '../domain/organization-roles.js';
import { ForbiddenRoleError, OrganizationNotFoundError } from '../domain/organizations.errors.js';
import {
  REQUIRED_ROLES_KEY,
  type RequestWithMembership,
} from './organization-access.decorators.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Lets a request pass only for an active member of the organization in `:orgId`.
 * Every reason to refuse access gives the same `OrganizationNotFoundError`,
 * so a user cannot learn which organizations exist.
 */
@Injectable()
export class OrganizationAccessGuard implements CanActivate {
  constructor(
    private readonly memberships: MembershipLookup,
    private readonly reflector: Reflector,
    private readonly logger: PinoLogger,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<RequestWithSession & RequestWithMembership & { params: { orgId?: string } }>();
    const orgId = request.params.orgId;
    const user = request.authUser;
    if (user === undefined) {
      throw new Error('OrganizationAccessGuard needs SessionGuard to run first');
    }
    if (orgId === undefined || !UUID.test(orgId)) {
      throw new OrganizationNotFoundError('Organization not found');
    }

    const membership = await this.memberships.findActive(orgId, user.id);
    if (membership === null) throw new OrganizationNotFoundError('Organization not found');
    // Before the role check, so a refusal by role names the organization too.
    this.logger.assign({ org_id: orgId });

    const roles = this.reflector.getAllAndOverride<OrganizationRoles[] | undefined>(
      REQUIRED_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (roles !== undefined && !roles.includes(membership.role)) {
      throw new ForbiddenRoleError('Your role does not allow this action');
    }

    request.organizationMembership = membership;
    return true;
  }
}
