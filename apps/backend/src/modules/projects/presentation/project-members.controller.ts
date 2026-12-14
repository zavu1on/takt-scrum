import { type AuthenticatedUser, CurrentUser } from '../../../auth/current-user.decorator.js';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type AddProjectMemberRequest,
  type ProjectMemberResponse,
  type ProjectMembersResponse,
  type UpdateProjectMemberRequest,
  addProjectMemberRequestSchema,
  projectMemberResponseSchema,
  projectMembersResponseSchema,
  updateProjectMemberRequestSchema,
} from '@takt/contracts';
import type { ActiveMembership } from '../../organizations/application/ports/membership-lookup.js';
import { CurrentMembership } from '../../organizations/presentation/organization-access.decorators.js';
import { AddProjectMemberUseCase } from '../application/use-cases/add-project-member.use-case.js';
import { ChangeProjectMemberUseCase } from '../application/use-cases/change-project-member.use-case.js';
import { ListProjectMembersUseCase } from '../application/use-cases/list-project-members.use-case.js';
import { RemoveProjectMemberUseCase } from '../application/use-cases/remove-project-member.use-case.js';
import type { ResolvedProjectAccess } from '../application/use-cases/resolve-project-access.use-case.js';
import { ProjectPermissions } from '../domain/project-access.js';
import type { ScrumRoles } from '../domain/project-access.js';
import type { ProjectRoles } from '../domain/project-roles.js';
import {
  CurrentProjectAccess,
  ProjectRoute,
  RequireProjectPermission,
} from './project-access.decorators.js';
import { parseMembershipIdParam } from './project-member-id-param.js';
import { toProjectMemberResponse } from './project.mapper.js';

@ApiTags('project-members')
@Controller('organizations/:orgId/projects/:projectKey/members')
@ProjectRoute()
export class ProjectMembersController {
  constructor(
    private readonly listMembers: ListProjectMembersUseCase,
    private readonly addMember: AddProjectMemberUseCase,
    private readonly changeMember: ChangeProjectMemberUseCase,
    private readonly removeMember: RemoveProjectMemberUseCase,
  ) {}

  @Get()
  @ApiOkResponse({ standardSchema: projectMembersResponseSchema })
  async list(
    @CurrentMembership() actor: ActiveMembership,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
  ): Promise<ProjectMembersResponse> {
    const views = await this.listMembers.execute({
      project,
      actorMembershipId: actor.membershipId,
    });
    return views.map(toProjectMemberResponse);
  }

  @Post()
  @RequireProjectPermission(ProjectPermissions.ManageMembers)
  @ApiCreatedResponse({ standardSchema: projectMemberResponseSchema })
  async add(
    @CurrentMembership() actor: ActiveMembership,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Body({ schema: addProjectMemberRequestSchema }) body: AddProjectMemberRequest,
  ): Promise<ProjectMemberResponse> {
    const view = await this.addMember.execute({
      organizationId: actor.organizationId,
      actorMembershipId: actor.membershipId,
      key: project.key.value,
      membershipId: body.membershipId,
      // The contract and the domain enums hold the same literal values.
      role: body.role as ProjectRoles,
      scrumRole: body.scrumRole as ScrumRoles | null | undefined,
    });
    return toProjectMemberResponse(view);
  }

  @Patch(':membershipId')
  @RequireProjectPermission(ProjectPermissions.ManageMembers)
  @ApiOkResponse({ standardSchema: projectMemberResponseSchema })
  async change(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentMembership() actor: ActiveMembership,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('membershipId') membershipId: string,
    @Body({ schema: updateProjectMemberRequestSchema }) body: UpdateProjectMemberRequest,
  ): Promise<ProjectMemberResponse> {
    const view = await this.changeMember.execute({
      organizationId: actor.organizationId,
      actorMembershipId: actor.membershipId,
      actorUserId: user.id,
      key: project.key.value,
      membershipId: parseMembershipIdParam(membershipId),
      role: body.role as ProjectRoles | undefined,
      scrumRole: body.scrumRole as ScrumRoles | null | undefined,
    });
    return toProjectMemberResponse(view);
  }

  @Delete(':membershipId')
  @RequireProjectPermission(ProjectPermissions.ManageMembers)
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentMembership() actor: ActiveMembership,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('membershipId') membershipId: string,
  ): Promise<void> {
    await this.removeMember.execute({
      organizationId: actor.organizationId,
      actorMembershipId: actor.membershipId,
      actorUserId: user.id,
      key: project.key.value,
      membershipId: parseMembershipIdParam(membershipId),
    });
  }
}
