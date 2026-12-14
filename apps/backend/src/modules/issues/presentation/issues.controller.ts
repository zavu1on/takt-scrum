import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type BacklogResponse,
  type CreateIssueRequest,
  type IssueSummary,
  type MoveIssueRequest,
  backlogResponseSchema,
  createIssueRequestSchema,
  issueSummarySchema,
  moveIssueRequestSchema,
} from '@takt/contracts';
import { z } from 'zod';
import { type AuthenticatedUser, CurrentUser } from '../../../auth/current-user.decorator.js';
import { ProjectPermissions } from '../../projects/domain/project-access.js';
import type { ResolvedProjectAccess } from '../../projects/application/use-cases/resolve-project-access.use-case.js';
import {
  CurrentProjectAccess,
  ProjectRoute,
  RequireProjectPermission,
} from '../../projects/presentation/project-access.decorators.js';
import { CreateIssueUseCase } from '../application/use-cases/create-issue.use-case.js';
import { GetBacklogUseCase } from '../application/use-cases/get-backlog.use-case.js';
import { MoveIssueInBacklogUseCase } from '../application/use-cases/move-issue-in-backlog.use-case.js';
import type { IssueTypes } from '../domain/issue-enums.js';
import { IssueNotFoundError } from '../domain/issues.errors.js';
import { toBacklogResponse, toIssueSummary } from './issue.mapper.js';

@ApiTags('issues')
@Controller('organizations/:orgId/projects/:projectKey')
@ProjectRoute()
export class IssuesController {
  constructor(
    private readonly createIssue: CreateIssueUseCase,
    private readonly getBacklog: GetBacklogUseCase,
    private readonly moveIssue: MoveIssueInBacklogUseCase,
  ) {}

  @Post('issues')
  @RequireProjectPermission(ProjectPermissions.EditIssues)
  @ApiCreatedResponse({ standardSchema: issueSummarySchema })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Body({ schema: createIssueRequestSchema }) body: CreateIssueRequest,
  ): Promise<IssueSummary> {
    const issue = await this.createIssue.execute({
      organizationId: project.organizationId,
      projectId: project.id,
      // The contract and the domain enums hold the same literal values.
      type: body.type as IssueTypes,
      title: body.title,
      storyPoints: body.storyPoints ?? null,
      reporterId: user.id,
    });
    return toIssueSummary(issue, project.key.value);
  }

  @Get('backlog')
  @ApiOkResponse({ standardSchema: backlogResponseSchema })
  async backlog(
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
  ): Promise<BacklogResponse> {
    const sections = await this.getBacklog.execute({ projectId: project.id });
    return toBacklogResponse(sections, project.key.value);
  }

  @Put('issues/:issueId/backlog-position')
  @HttpCode(204)
  @RequireProjectPermission(ProjectPermissions.RankBacklog)
  @ApiNoContentResponse()
  async moveInBacklog(
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('issueId') issueId: string,
    @Body({ schema: moveIssueRequestSchema }) body: MoveIssueRequest,
  ): Promise<void> {
    // A value that is not a UUID cannot name an issue, and the database would reject the cast.
    if (!z.uuid().safeParse(issueId).success) {
      throw new IssueNotFoundError('The issue is not found in the project');
    }
    await this.moveIssue.execute({
      organizationId: project.organizationId,
      projectId: project.id,
      issueId,
      afterIssueId: body.afterIssueId,
    });
  }
}
