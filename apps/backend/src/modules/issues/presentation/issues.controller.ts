import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type BacklogResponse,
  type BlockIssueRequest,
  type CreateIssueRequest,
  type IssueSummary,
  type MoveIssueRequest,
  backlogResponseSchema,
  blockIssueRequestSchema,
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
import { BlockIssueUseCase } from '../application/use-cases/block-issue.use-case.js';
import { DeleteIssueUseCase } from '../application/use-cases/delete-issue.use-case.js';
import { UnblockIssueUseCase } from '../application/use-cases/unblock-issue.use-case.js';
import { CreateIssueUseCase } from '../application/use-cases/create-issue.use-case.js';
import { GetIssueUseCase } from '../application/use-cases/get-issue.use-case.js';
import { GetBacklogUseCase } from '../application/use-cases/get-backlog.use-case.js';
import {
  type UpdateIssueFields,
  UpdateIssueUseCase,
} from '../application/use-cases/update-issue.use-case.js';
import { MoveIssueInBacklogUseCase } from '../application/use-cases/move-issue-in-backlog.use-case.js';
import type { IssueTypes } from '../domain/issue-enums.js';
import { IssueNotFoundError } from '../domain/issues.errors.js';
import {
  issueDetailBodySchema,
  toBacklogResponse,
  toIssueDetail,
  toIssueSummary,
  updateIssueBodySchema,
} from './issue.mapper.js';

@ApiTags('issues')
@Controller('organizations/:orgId/projects/:projectKey')
@ProjectRoute()
export class IssuesController {
  constructor(
    private readonly createIssue: CreateIssueUseCase,
    private readonly getBacklog: GetBacklogUseCase,
    private readonly getIssue: GetIssueUseCase,
    private readonly moveIssue: MoveIssueInBacklogUseCase,
    private readonly updateIssue: UpdateIssueUseCase,
    private readonly blockIssue: BlockIssueUseCase,
    private readonly unblockIssue: UnblockIssueUseCase,
    private readonly deleteIssue: DeleteIssueUseCase,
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
    const backlog = await this.getBacklog.execute({ projectId: project.id });
    return toBacklogResponse(backlog, project.key.value);
  }

  @Get('issues/:issueRef')
  @ApiOkResponse({ standardSchema: issueDetailBodySchema })
  async read(
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('issueRef') issueRef: string,
  ): Promise<unknown> {
    const card = await this.getIssue.execute({
      projectId: project.id,
      projectKey: project.key.value,
      ref: issueRef,
    });
    return toIssueDetail(card, project.key.value);
  }

  @Patch('issues/:issueRef')
  @RequireProjectPermission(ProjectPermissions.EditIssues)
  @ApiOkResponse({ standardSchema: issueDetailBodySchema })
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('issueRef') issueRef: string,
    @Body({ schema: updateIssueBodySchema }) body: UpdateIssueFields,
  ): Promise<unknown> {
    await this.updateIssue.execute({
      organizationId: project.organizationId,
      projectId: project.id,
      projectKey: project.key.value,
      ref: issueRef,
      actorUserId: user.id,
      changes: body,
    });
    // Read after the commit, so that the answer has the same shape as the GET.
    const card = await this.getIssue.execute({
      projectId: project.id,
      projectKey: project.key.value,
      ref: issueRef,
    });
    return toIssueDetail(card, project.key.value);
  }

  @Delete('issues/:issueRef')
  @HttpCode(204)
  @RequireProjectPermission(ProjectPermissions.EditIssues)
  @ApiNoContentResponse()
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('issueRef') issueRef: string,
  ): Promise<void> {
    await this.deleteIssue.execute({
      organizationId: project.organizationId,
      projectId: project.id,
      projectKey: project.key.value,
      ref: issueRef,
      actorUserId: user.id,
    });
  }

  @Put('issues/:issueRef/blocker')
  @RequireProjectPermission(ProjectPermissions.EditIssues)
  @ApiOkResponse({ standardSchema: issueDetailBodySchema })
  async block(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('issueRef') issueRef: string,
    @Body({ schema: blockIssueRequestSchema }) body: BlockIssueRequest,
  ): Promise<unknown> {
    await this.blockIssue.execute({
      organizationId: project.organizationId,
      projectId: project.id,
      projectKey: project.key.value,
      ref: issueRef,
      actorUserId: user.id,
      reason: body.reason,
      blockingIssueId: body.blockingIssueId,
    });
    return this.readCard(project, issueRef);
  }

  @Delete('issues/:issueRef/blocker')
  @RequireProjectPermission(ProjectPermissions.EditIssues)
  @ApiOkResponse({ standardSchema: issueDetailBodySchema })
  async unblock(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('issueRef') issueRef: string,
  ): Promise<unknown> {
    await this.unblockIssue.execute({
      organizationId: project.organizationId,
      projectId: project.id,
      projectKey: project.key.value,
      ref: issueRef,
      actorUserId: user.id,
    });
    return this.readCard(project, issueRef);
  }

  @Put('issues/:issueId/backlog-position')
  @HttpCode(204)
  @RequireProjectPermission(ProjectPermissions.RankBacklog)
  @ApiNoContentResponse()
  async moveInBacklog(
    @CurrentUser() user: AuthenticatedUser,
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
      sprintId: body.sprintId,
      afterIssueId: body.afterIssueId,
      actorUserId: user.id,
    });
  }

  /** Reads the card after the commit, so that the answer has the same shape as the GET. */
  private async readCard(project: ResolvedProjectAccess['project'], issueRef: string) {
    const card = await this.getIssue.execute({
      projectId: project.id,
      projectKey: project.key.value,
      ref: issueRef,
    });
    return toIssueDetail(card, project.key.value);
  }
}
