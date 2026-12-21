import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type CreateSprintRequest,
  type Sprint,
  type SprintDefaultsResponse,
  type StartSprintRequest,
  createSprintRequestSchema,
  sprintDefaultsResponseSchema,
  sprintSchema,
  startSprintRequestSchema,
} from '@takt/contracts';
import type { ActiveMembership } from '../../organizations/application/ports/membership-lookup.js';
import { CurrentMembership } from '../../organizations/presentation/organization-access.decorators.js';
import type { ResolvedProjectAccess } from '../../projects/application/use-cases/resolve-project-access.use-case.js';
import { ProjectPermissions } from '../../projects/domain/project-access.js';
import {
  CurrentProjectAccess,
  ProjectRoute,
  RequireProjectPermission,
} from '../../projects/presentation/project-access.decorators.js';
import { GetSprintDefaultsUseCase } from '../application/use-cases/get-sprint-defaults.use-case.js';
import { StartSprintUseCase } from '../application/use-cases/start-sprint.use-case.js';
import { PlanSprintUseCase } from '../application/use-cases/plan-sprint.use-case.js';
import { toSprintBody, toSprintDefaultsBody } from './sprint.mapper.js';

@ApiTags('sprints')
@Controller('organizations/:orgId/projects/:projectKey/sprints')
@ProjectRoute()
export class SprintsController {
  constructor(
    private readonly planSprint: PlanSprintUseCase,
    private readonly getDefaults: GetSprintDefaultsUseCase,
    private readonly startSprint: StartSprintUseCase,
  ) {}

  @Get('defaults')
  @RequireProjectPermission(ProjectPermissions.ManageSprints)
  @ApiOkResponse({ standardSchema: sprintDefaultsResponseSchema })
  async defaults(
    @CurrentMembership() actor: ActiveMembership,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
  ): Promise<SprintDefaultsResponse> {
    const defaults = await this.getDefaults.execute({
      organizationId: project.organizationId,
      membershipId: actor.membershipId,
      projectId: project.id,
      sprintLengthDays: project.sprintLength.days,
    });
    return toSprintDefaultsBody(defaults);
  }

  @Post()
  @RequireProjectPermission(ProjectPermissions.ManageSprints)
  @ApiCreatedResponse({ standardSchema: sprintSchema })
  async create(
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Body({ schema: createSprintRequestSchema }) body: CreateSprintRequest,
  ): Promise<Sprint> {
    const sprint = await this.planSprint.execute({
      organizationId: project.organizationId,
      projectId: project.id,
      name: body.name,
      startDate: body.startDate,
      endDate: body.endDate,
    });
    return toSprintBody(sprint);
  }

  @Post(':sprintId/start')
  @HttpCode(200)
  @RequireProjectPermission(ProjectPermissions.ManageSprints)
  @ApiOkResponse({ standardSchema: sprintSchema })
  async start(
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('sprintId') sprintId: string,
    @Body({ schema: startSprintRequestSchema }) body: StartSprintRequest,
  ): Promise<Sprint> {
    const sprint = await this.startSprint.execute({
      organizationId: project.organizationId,
      projectId: project.id,
      sprintId,
      goal: body.goal,
      startDate: body.startDate,
      endDate: body.endDate,
    });
    return toSprintBody(sprint);
  }
}
