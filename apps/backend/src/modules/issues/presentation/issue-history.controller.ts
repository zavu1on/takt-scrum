import { Controller, Get, Param } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type IssueHistoryResponse, issueHistoryResponseSchema } from '@takt/contracts';
import type { ResolvedProjectAccess } from '../../projects/application/use-cases/resolve-project-access.use-case.js';
import { ProjectPermissions } from '../../projects/domain/project-access.js';
import {
  CurrentProjectAccess,
  ProjectRoute,
  RequireProjectPermission,
} from '../../projects/presentation/project-access.decorators.js';
import { GetIssueHistoryUseCase } from '../application/use-cases/get-issue-history.use-case.js';
import { toIssueHistoryResponse } from './issue-history.mapper.js';

@ApiTags('issues')
@Controller('organizations/:orgId/projects/:projectKey/issues/:issueRef/history')
@ProjectRoute()
export class IssueHistoryController {
  constructor(private readonly getHistory: GetIssueHistoryUseCase) {}

  @Get()
  @RequireProjectPermission(ProjectPermissions.View)
  @ApiOkResponse({ standardSchema: issueHistoryResponseSchema })
  async list(
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('issueRef') issueRef: string,
  ): Promise<IssueHistoryResponse> {
    const cards = await this.getHistory.execute({
      organizationId: project.organizationId,
      projectId: project.id,
      projectKey: project.key.value,
      ref: issueRef,
    });
    return toIssueHistoryResponse(cards);
  }
}
