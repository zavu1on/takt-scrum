import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type CompleteSprintRequest,
  type CreateSprintRequest,
  type Sprint,
  type SprintBurndownResponse,
  type SprintDefaultsResponse,
  type SprintHistoryResponse,
  type SprintOverviewResponse,
  type StartSprintRequest,
  type StartedSprintsResponse,
  type VelocityReportResponse,
  completeSprintRequestSchema,
  createSprintRequestSchema,
  sprintBurndownResponseSchema,
  sprintDefaultsResponseSchema,
  sprintHistoryResponseSchema,
  sprintOverviewResponseSchema,
  sprintSchema,
  startSprintRequestSchema,
  startedSprintsResponseSchema,
  velocityReportResponseSchema,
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
import { CompleteSprintUseCase } from '../application/use-cases/complete-sprint.use-case.js';
import { GetSprintBurndownUseCase } from '../application/use-cases/get-sprint-burndown.use-case.js';
import { GetSprintDefaultsUseCase } from '../application/use-cases/get-sprint-defaults.use-case.js';
import { GetSprintOverviewUseCase } from '../application/use-cases/get-sprint-overview.use-case.js';
import { ListCompletedSprintsUseCase } from '../application/use-cases/list-completed-sprints.use-case.js';
import { ListStartedSprintsUseCase } from '../application/use-cases/list-started-sprints.use-case.js';
import { GetVelocityReportUseCase } from '../application/use-cases/get-velocity-report.use-case.js';
import { StartSprintUseCase } from '../application/use-cases/start-sprint.use-case.js';
import { PlanSprintUseCase } from '../application/use-cases/plan-sprint.use-case.js';
import { parseSprintNumberParam } from './sprint-number-param.js';
import {
  toSprintBody,
  toSprintBurndownBody,
  toSprintDefaultsBody,
  toSprintHistoryBody,
  toSprintOverviewBody,
  toStartedSprintsBody,
  toVelocityReportBody,
} from './sprint.mapper.js';

@ApiTags('sprints')
@Controller('organizations/:orgId/projects/:projectKey/sprints')
@ProjectRoute()
export class SprintsController {
  constructor(
    private readonly planSprint: PlanSprintUseCase,
    private readonly getDefaults: GetSprintDefaultsUseCase,
    private readonly startSprint: StartSprintUseCase,
    private readonly getOverview: GetSprintOverviewUseCase,
    private readonly completeSprint: CompleteSprintUseCase,
    private readonly listCompleted: ListCompletedSprintsUseCase,
    private readonly listStarted: ListStartedSprintsUseCase,
    private readonly getBurndown: GetSprintBurndownUseCase,
    private readonly getVelocityReport: GetVelocityReportUseCase,
  ) {}

  @Get()
  @ApiOkResponse({ standardSchema: sprintHistoryResponseSchema })
  async history(
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
  ): Promise<SprintHistoryResponse> {
    const sprints = await this.listCompleted.execute({ projectId: project.id });
    return toSprintHistoryBody(sprints);
  }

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

  @Get('started')
  @ApiOkResponse({ standardSchema: startedSprintsResponseSchema })
  async started(
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
  ): Promise<StartedSprintsResponse> {
    const sprints = await this.listStarted.execute({ projectId: project.id });
    return toStartedSprintsBody(sprints);
  }

  @Get('velocity')
  @ApiOkResponse({ standardSchema: velocityReportResponseSchema })
  async velocity(
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
  ): Promise<VelocityReportResponse> {
    const report = await this.getVelocityReport.execute({ projectId: project.id });
    return toVelocityReportBody(report);
  }

  // Declared after `defaults`, `started` and `velocity`, so that the static segments win over the
  // number.
  @Get(':sprintNumber')
  @ApiOkResponse({ standardSchema: sprintOverviewResponseSchema })
  async overview(
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('sprintNumber') sprintNumber: string,
  ): Promise<SprintOverviewResponse> {
    const overview = await this.getOverview.execute({
      projectId: project.id,
      number: parseSprintNumberParam(sprintNumber),
    });
    return toSprintOverviewBody(overview, project.key.value);
  }

  @Get(':sprintNumber/burndown')
  @ApiOkResponse({ standardSchema: sprintBurndownResponseSchema })
  async burndown(
    @CurrentMembership() actor: ActiveMembership,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('sprintNumber') sprintNumber: string,
  ): Promise<SprintBurndownResponse> {
    const report = await this.getBurndown.execute({
      organizationId: project.organizationId,
      membershipId: actor.membershipId,
      projectId: project.id,
      number: parseSprintNumberParam(sprintNumber),
    });
    return toSprintBurndownBody(report, project.key.value);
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

  @Post(':sprintId/complete')
  @HttpCode(200)
  @RequireProjectPermission(ProjectPermissions.ManageSprints)
  @ApiOkResponse({ standardSchema: sprintSchema })
  async complete(
    @CurrentMembership() actor: ActiveMembership,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('sprintId') sprintId: string,
    @Body({ schema: completeSprintRequestSchema }) body: CompleteSprintRequest,
  ): Promise<Sprint> {
    const sprint = await this.completeSprint.execute({
      ...body,
      organizationId: project.organizationId,
      membershipId: actor.membershipId,
      projectId: project.id,
      projectKey: project.key.value,
      sprintLengthDays: project.sprintLength.days,
      sprintId,
    });
    return toSprintBody(sprint);
  }
}
