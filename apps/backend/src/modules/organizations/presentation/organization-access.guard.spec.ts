import { Controller, Get, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PinoLogger } from 'nestjs-pino';
import { describe, expect, it } from 'vitest';
import { Membership } from '../domain/membership.js';
import { MembershipStatuses, OrganizationRoles } from '../domain/organization-roles.js';
import { ForbiddenRoleError, OrganizationNotFoundError } from '../domain/organizations.errors.js';
import { InMemoryMembershipLookup } from '../testing/in-memory-membership-lookup.js';
import { anOrganization } from '../testing/organization.factory.js';
import { OrganizationRoute, RequireRoles } from './organization-access.decorators.js';
import { OrganizationAccessGuard } from './organization-access.guard.js';

const ORG_ID = '0192f3a0-0000-7000-8000-000000000001';
const ANNA = 'anna';
const NOW = new Date('2026-12-12T10:00:00Z');

@OrganizationRoute()
@Controller('probe/:orgId')
class ProbeController {
  @Get('read')
  read() {}

  @Get('manage')
  @RequireRoles(OrganizationRoles.Owner, OrganizationRoles.Admin)
  manage() {}
}

const member = (userId: string, role: OrganizationRoles, status = MembershipStatuses.Active) =>
  Membership.restore({
    id: `membership-${userId}`,
    userId,
    role,
    status,
    joinedAt: NOW,
    removedAt: status === MembershipStatuses.Removed ? NOW : null,
    lastVisitedAt: null,
  });

describe('OrganizationAccessGuard', () => {
  const lookup = new InMemoryMembershipLookup();
  // `assign` works only inside a request; the log fields are tested in `http-logging.int-spec.ts`.
  const logger = { assign: () => {} } as unknown as PinoLogger;
  const guard = new OrganizationAccessGuard(lookup, new Reflector(), logger);

  const run = (handler: keyof ProbeController, params: { orgId?: string }, userId = ANNA) => {
    const request: Record<string, unknown> = { params, authUser: { id: userId } };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => ProbeController.prototype[handler],
      getClass: () => ProbeController,
    } as unknown as ExecutionContext;
    return { request, result: guard.canActivate(context) };
  };

  lookup.add(
    anOrganization({
      id: ORG_ID,
      ownerId: 'owner',
      extraMemberships: [
        member(ANNA, OrganizationRoles.Admin),
        member('vera', OrganizationRoles.Member),
        member('boris', OrganizationRoles.Member, MembershipStatuses.Removed),
      ],
    }),
  );

  it('lets a member read the organization and exposes the membership', async () => {
    const { request, result } = run('read', { orgId: ORG_ID }, 'vera');

    await expect(result).resolves.toBe(true);
    expect(request.organizationMembership).toEqual({
      organizationId: ORG_ID,
      membershipId: 'membership-vera',
      role: OrganizationRoles.Member,
    });
  });

  it('hides an organization where the user has no membership', async () => {
    await expect(run('read', { orgId: ORG_ID }, 'stranger').result).rejects.toThrow(
      OrganizationNotFoundError,
    );
  });

  it('hides an organization that does not exist', async () => {
    await expect(
      run('read', { orgId: '0192f3a0-0000-7000-8000-0000000000ff' }).result,
    ).rejects.toThrow(OrganizationNotFoundError);
  });

  it('hides an organization when the orgId is not a UUID', async () => {
    await expect(run('read', { orgId: 'acme' }).result).rejects.toThrow(OrganizationNotFoundError);
  });

  it('hides an organization from a removed member', async () => {
    await expect(run('read', { orgId: ORG_ID }, 'boris').result).rejects.toThrow(
      OrganizationNotFoundError,
    );
  });

  it('hides a deleted organization from its members', async () => {
    const deletedId = '0192f3a0-0000-7000-8000-0000000000dd';
    lookup.add(anOrganization({ id: deletedId, ownerId: ANNA, deletedAt: NOW }));

    await expect(run('read', { orgId: deletedId }).result).rejects.toThrow(
      OrganizationNotFoundError,
    );
  });

  it('refuses a Member on a route for Owner and Admin', async () => {
    await expect(run('manage', { orgId: ORG_ID }, 'vera').result).rejects.toThrow(
      ForbiddenRoleError,
    );
  });

  it('lets an Admin pass a route for Owner and Admin', async () => {
    await expect(run('manage', { orgId: ORG_ID }).result).resolves.toBe(true);
  });

  it('checks the membership before the role', async () => {
    await expect(run('manage', { orgId: ORG_ID }, 'stranger').result).rejects.toThrow(
      OrganizationNotFoundError,
    );
  });
});
