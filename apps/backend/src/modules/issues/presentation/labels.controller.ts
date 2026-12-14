import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type CreateLabelRequest,
  type Label,
  type LabelsResponse,
  createLabelRequestSchema,
  labelSchema,
  labelsResponseSchema,
} from '@takt/contracts';
import { ProjectPermissions } from '../../projects/domain/project-access.js';
import type { ResolvedProjectAccess } from '../../projects/application/use-cases/resolve-project-access.use-case.js';
import {
  CurrentProjectAccess,
  ProjectRoute,
  RequireProjectPermission,
} from '../../projects/presentation/project-access.decorators.js';
import { CreateLabelUseCase } from '../application/use-cases/create-label.use-case.js';
import { ListLabelsUseCase } from '../application/use-cases/list-labels.use-case.js';
import { toLabel } from './issue.mapper.js';

@ApiTags('issues')
@Controller('organizations/:orgId/projects/:projectKey/labels')
@ProjectRoute()
export class LabelsController {
  constructor(
    private readonly listLabels: ListLabelsUseCase,
    private readonly createLabel: CreateLabelUseCase,
  ) {}

  @Get()
  @ApiOkResponse({ standardSchema: labelsResponseSchema })
  async list(@CurrentProjectAccess() { project }: ResolvedProjectAccess): Promise<LabelsResponse> {
    const labels = await this.listLabels.execute({ projectId: project.id });
    return labels.map(toLabel);
  }

  @Post()
  @RequireProjectPermission(ProjectPermissions.EditIssues)
  @ApiCreatedResponse({ standardSchema: labelSchema })
  async create(
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Body({ schema: createLabelRequestSchema }) body: CreateLabelRequest,
  ): Promise<Label> {
    const label = await this.createLabel.execute({
      organizationId: project.organizationId,
      projectId: project.id,
      name: body.name,
    });
    return toLabel(label);
  }
}
