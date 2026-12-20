import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type CreateProjectRequest,
  type ProjectKeyAvailabilityResponse,
  type ProjectResponse,
  type ProjectsResponse,
  createProjectRequestSchema,
  projectKeyAvailabilityQuerySchema,
  projectKeyAvailabilityResponseSchema,
  projectResponseSchema,
  projectsResponseSchema,
} from '@takt/contracts';
import { z } from 'zod';
import type { ActiveMembership } from '../../organizations/application/ports/membership-lookup.js';
import { OrganizationRoles } from '../../organizations/domain/organization-roles.js';
import {
  CurrentMembership,
  OrganizationRoute,
} from '../../organizations/presentation/organization-access.decorators.js';
import { CheckProjectKeyAvailabilityUseCase } from '../application/use-cases/check-project-key-availability.use-case.js';
import { MarkProjectFavoriteUseCase } from '../application/use-cases/mark-project-favorite.use-case.js';
import { RecordProjectOpeningUseCase } from '../application/use-cases/record-project-opening.use-case.js';
import { UnmarkProjectFavoriteUseCase } from '../application/use-cases/unmark-project-favorite.use-case.js';
import { GetProjectUseCase } from '../application/use-cases/get-project.use-case.js';
import { ListProjectsUseCase } from '../application/use-cases/list-projects.use-case.js';
import { CreateProjectUseCase } from '../application/use-cases/create-project.use-case.js';
import type { ResolvedProjectAccess } from '../application/use-cases/resolve-project-access.use-case.js';
import { ProjectAccess } from '../domain/project-access.js';
import { CreatorOrganizationRoles } from '../domain/project-creator.js';
import { toAccessOrganizationRole } from './access-organization-role.js';
import { CurrentProjectAccess, ProjectRoute } from './project-access.decorators.js';
import { parseProjectKeyParam } from './project-key-param.js';
import { toProjectResponse, toProjectSummary } from './project.mapper.js';

// The key format is checked by the domain, so a wrong key gets the code INVALID_PROJECT_KEY
// instead of a generic validation error.
const createBodySchema = createProjectRequestSchema.extend({ key: z.string() });

const CREATOR_ROLES: Record<OrganizationRoles, CreatorOrganizationRoles> = {
  [OrganizationRoles.Owner]: CreatorOrganizationRoles.Owner,
  [OrganizationRoles.Admin]: CreatorOrganizationRoles.Admin,
  [OrganizationRoles.Member]: CreatorOrganizationRoles.Member,
};

@ApiTags('projects')
@Controller('organizations/:orgId/projects')
@OrganizationRoute()
export class ProjectsController {
  constructor(
    private readonly createProject: CreateProjectUseCase,
    private readonly checkKeyAvailability: CheckProjectKeyAvailabilityUseCase,
    private readonly getProject: GetProjectUseCase,
    private readonly listProjects: ListProjectsUseCase,
    private readonly markFavorite: MarkProjectFavoriteUseCase,
    private readonly unmarkFavorite: UnmarkProjectFavoriteUseCase,
    private readonly recordOpening: RecordProjectOpeningUseCase,
  ) {}

  @Get()
  @ApiOkResponse({ standardSchema: projectsResponseSchema })
  async list(@CurrentMembership() actor: ActiveMembership): Promise<ProjectsResponse> {
    const items = await this.listProjects.execute({
      organizationId: actor.organizationId,
      membershipId: actor.membershipId,
    });
    return items.map(toProjectSummary);
  }

  @Post()
  @ApiCreatedResponse({ standardSchema: projectResponseSchema })
  async create(
    @CurrentMembership() actor: ActiveMembership,
    @Body({ schema: createBodySchema }) body: CreateProjectRequest,
  ): Promise<ProjectResponse> {
    const project = await this.createProject.execute({
      organizationId: actor.organizationId,
      membershipId: actor.membershipId,
      organizationRole: CREATOR_ROLES[actor.role],
      key: body.key,
      name: body.name,
      description: body.description,
      sprintLength: body.defaultSprintDays,
    });
    const member =
      project.members.find((candidate) => candidate.membershipId === actor.membershipId) ?? null;
    const access = ProjectAccess.of(toAccessOrganizationRole(actor.role), member);
    return toProjectResponse(project, actor.membershipId, access);
  }

  // Declared before the routes with `:projectKey`, so the fixed path is read first.
  @Get('key-availability')
  @ApiOkResponse({ standardSchema: projectKeyAvailabilityResponseSchema })
  checkKey(
    @CurrentMembership() actor: ActiveMembership,
    @Query({ schema: projectKeyAvailabilityQuerySchema }) query: { key: string },
  ): Promise<ProjectKeyAvailabilityResponse> {
    return this.checkKeyAvailability.execute({
      organizationId: actor.organizationId,
      key: query.key,
    });
  }

  @Get(':projectKey')
  @ProjectRoute()
  @ApiOkResponse({ standardSchema: projectResponseSchema })
  async get(
    @CurrentMembership() actor: ActiveMembership,
    @CurrentProjectAccess() { access }: ResolvedProjectAccess,
    @Param('projectKey') projectKey: string,
  ): Promise<ProjectResponse> {
    const { project, state } = await this.getProject.execute({
      organizationId: actor.organizationId,
      membershipId: actor.membershipId,
      key: parseProjectKeyParam(projectKey),
    });
    return toProjectResponse(project, actor.membershipId, access, state);
  }

  @Put(':projectKey/favorite')
  @ProjectRoute()
  @HttpCode(204)
  async favorite(
    @CurrentMembership() actor: ActiveMembership,
    @Param('projectKey') projectKey: string,
  ): Promise<void> {
    await this.markFavorite.execute(this.stateCommand(actor, projectKey));
  }

  @Delete(':projectKey/favorite')
  @ProjectRoute()
  @HttpCode(204)
  async unfavorite(
    @CurrentMembership() actor: ActiveMembership,
    @Param('projectKey') projectKey: string,
  ): Promise<void> {
    await this.unmarkFavorite.execute(this.stateCommand(actor, projectKey));
  }

  @Put(':projectKey/visit')
  @ProjectRoute()
  @HttpCode(204)
  async visit(
    @CurrentMembership() actor: ActiveMembership,
    @Param('projectKey') projectKey: string,
  ): Promise<void> {
    await this.recordOpening.execute(this.stateCommand(actor, projectKey));
  }

  private stateCommand(actor: ActiveMembership, projectKey: string) {
    return {
      organizationId: actor.organizationId,
      membershipId: actor.membershipId,
      key: parseProjectKeyParam(projectKey),
    };
  }
}
