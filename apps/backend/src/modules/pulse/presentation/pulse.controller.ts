import { Controller, Get, Param } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type SprintPulseResponse, sprintPulseResponseSchema } from '@takt/contracts';
import type { ActiveMembership } from '../../organizations/application/ports/membership-lookup.js';
import { CurrentMembership } from '../../organizations/presentation/organization-access.decorators.js';
import type { ResolvedProjectAccess } from '../../projects/application/use-cases/resolve-project-access.use-case.js';
import { ProjectPermissions } from '../../projects/domain/project-access.js';
import {
  CurrentProjectAccess,
  ProjectRoute,
  RequireProjectPermission,
} from '../../projects/presentation/project-access.decorators.js';
import { GetSprintPulseUseCase } from '../application/use-cases/get-sprint-pulse.use-case.js';
import { toPulseResponse } from './pulse.mapper.js';

@ApiTags('pulse')
@Controller('organizations/:orgId/projects/:projectKey/sprints/:sprintId/pulse')
@ProjectRoute()
@RequireProjectPermission(ProjectPermissions.View)
export class PulseController {
  constructor(private readonly getPulse: GetSprintPulseUseCase) {}

  @Get()
  @ApiOkResponse({ standardSchema: sprintPulseResponseSchema })
  async pulse(
    @CurrentMembership() actor: ActiveMembership,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('sprintId') sprintId: string,
  ): Promise<SprintPulseResponse> {
    const result = await this.getPulse.execute({
      organizationId: project.organizationId,
      membershipId: actor.membershipId,
      projectId: project.id,
      projectKey: project.key.value,
      sprintId,
    });
    return toPulseResponse(result, project.key.value);
  }
}
