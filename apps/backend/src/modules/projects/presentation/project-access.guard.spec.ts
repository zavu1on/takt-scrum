import { Controller, Get, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { OrganizationRoles } from '../../organizations/domain/organization-roles.js';
import { ResolveProjectAccessUseCase } from '../application/use-cases/resolve-project-access.use-case.js';
import { ProjectPermissions } from '../domain/project-access.js';
import { ProjectNotFoundError, ProjectPermissionDeniedError } from '../domain/projects.errors.js';
import { InMemoryProjectRepository } from '../testing/in-memory-project.repository.js';
import { aProject } from '../testing/project.factory.js';
import { ProjectRoute, RequireProjectPermission } from './project-access.decorators.js';
import { ProjectAccessGuard } from './project-access.guard.js';

@ProjectRoute()
@Controller('probe')
class ProbeController {
  @Get('read')
  read() {}

  @Get('manage')
  @RequireProjectPermission(ProjectPermissions.ManageMembers)
  manage() {}
}

describe('ProjectAccessGuard', () => {
  const setup = async () => {
    const projects = new InMemoryProjectRepository();
    await projects.add(aProject());
    return new ProjectAccessGuard(new ResolveProjectAccessUseCase(projects), new Reflector());
  };

  const run = (
    guard: ProjectAccessGuard,
    handler: keyof ProbeController,
    projectKey: string,
    membershipId: string,
  ) => {
    const request: Record<string, unknown> = {
      params: { projectKey },
      organizationMembership: {
        organizationId: 'org-1',
        membershipId,
        role: OrganizationRoles.Member,
      },
    };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => ProbeController.prototype[handler],
      getClass: () => ProbeController,
    } as unknown as ExecutionContext;
    return { request, result: guard.canActivate(context) };
  };

  it('lets an implicit Viewer pass a route without a required permission', async () => {
    const { request, result } = run(await setup(), 'read', 'TKT', 'outsider');

    await expect(result).resolves.toBe(true);
    expect(request.projectAccess).toBeDefined();
  });

  it('refuses a Viewer a route that needs manage_members', async () => {
    const { result } = run(await setup(), 'manage', 'TKT', 'outsider');

    await expect(result).rejects.toBeInstanceOf(ProjectPermissionDeniedError);
  });

  it('lets a Lead pass a route that needs manage_members', async () => {
    const { result } = run(await setup(), 'manage', 'TKT', 'membership-1');

    await expect(result).resolves.toBe(true);
  });

  it('answers not found for an unknown project before any role check', async () => {
    const { result } = run(await setup(), 'manage', 'NOPE', 'outsider');

    await expect(result).rejects.toBeInstanceOf(ProjectNotFoundError);
  });
});
