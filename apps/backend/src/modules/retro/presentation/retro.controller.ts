import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type CreateRetroCardRequest,
  type RetroCard,
  type RetroResponse,
  type SprintReplayResponse,
  type UpdateRetroCardRequest,
  createRetroCardRequestSchema,
  retroCardSchema,
  retroResponseSchema,
  sprintReplayResponseSchema,
  updateRetroCardRequestSchema,
} from '@takt/contracts';
import { CurrentUser, type AuthenticatedUser } from '../../../auth/current-user.decorator.js';
import { LiveReadThrottle } from '../../../common/live-read-throttle.js';
import type { ActiveMembership } from '../../organizations/application/ports/membership-lookup.js';
import { CurrentMembership } from '../../organizations/presentation/organization-access.decorators.js';
import type { ResolvedProjectAccess } from '../../projects/application/use-cases/resolve-project-access.use-case.js';
import { ProjectPermissions } from '../../projects/domain/project-access.js';
import { ProjectRoles } from '../../projects/domain/project-roles.js';
import {
  CurrentProjectAccess,
  ProjectRoute,
  RequireProjectPermission,
} from '../../projects/presentation/project-access.decorators.js';
import type { RetroColumns } from '../domain/retro-columns.js';
import { parseSprintNumberParam } from '../../sprints/presentation/sprint-number-param.js';
import { AddRetroCardUseCase } from '../application/use-cases/add-retro-card.use-case.js';
import { DeleteRetroCardUseCase } from '../application/use-cases/delete-retro-card.use-case.js';
import { EditRetroCardUseCase } from '../application/use-cases/edit-retro-card.use-case.js';
import { GetRetroUseCase } from '../application/use-cases/get-retro.use-case.js';
import { GetSprintReplayUseCase } from '../application/use-cases/get-sprint-replay.use-case.js';
import { toSprintReplayResponse } from './sprint-replay.mapper.js';

/** What the domain needs to know about the current user. */
const actorOf = (user: AuthenticatedUser, { access }: ResolvedProjectAccess) => ({
  userId: user.id,
  isLead: access.role === ProjectRoles.Lead,
  canJoinRetro: access.can(ProjectPermissions.JoinRetro),
});

@ApiTags('retro')
@Controller('organizations/:orgId/projects/:projectKey/sprints/:sprintNumber/retro')
@ProjectRoute()
export class RetroController {
  constructor(
    private readonly getRetro: GetRetroUseCase,
    private readonly addRetroCard: AddRetroCardUseCase,
    private readonly editRetroCard: EditRetroCardUseCase,
    private readonly deleteRetroCard: DeleteRetroCardUseCase,
    private readonly getSprintReplay: GetSprintReplayUseCase,
  ) {}

  @Get()
  @LiveReadThrottle()
  @ApiOkResponse({ standardSchema: retroResponseSchema })
  async read(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentProjectAccess() resolved: ResolvedProjectAccess,
    @Param('sprintNumber') sprintNumber: string,
  ): Promise<RetroResponse> {
    const retro = await this.getRetro.execute({
      ...actorOf(user, resolved),
      organizationId: resolved.project.organizationId,
      projectId: resolved.project.id,
      sprintNumber: parseSprintNumberParam(sprintNumber),
    });
    return retroResponseSchema.parse(retro);
  }

  @Get('replay')
  @ApiOkResponse({ standardSchema: sprintReplayResponseSchema })
  async replay(
    @CurrentProjectAccess() resolved: ResolvedProjectAccess,
    @CurrentMembership() membership: ActiveMembership,
    @Param('sprintNumber') sprintNumber: string,
  ): Promise<SprintReplayResponse> {
    const replay = await this.getSprintReplay.execute({
      organizationId: resolved.project.organizationId,
      membershipId: membership.membershipId,
      projectId: resolved.project.id,
      sprintNumber: parseSprintNumberParam(sprintNumber),
    });
    return toSprintReplayResponse(replay, resolved.project.key.value);
  }

  @Post('cards')
  @RequireProjectPermission(ProjectPermissions.JoinRetro)
  @ApiCreatedResponse({ standardSchema: retroCardSchema })
  async add(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentProjectAccess() resolved: ResolvedProjectAccess,
    @Param('sprintNumber') sprintNumber: string,
    @Body({ schema: createRetroCardRequestSchema }) body: CreateRetroCardRequest,
  ): Promise<RetroCard> {
    const card = await this.addRetroCard.execute({
      ...actorOf(user, resolved),
      organizationId: resolved.project.organizationId,
      projectId: resolved.project.id,
      sprintNumber: parseSprintNumberParam(sprintNumber),
      // The contract and the domain name the same three columns.
      column: body.column as RetroColumns,
      text: body.text,
    });
    return retroCardSchema.parse(card);
  }

  @Patch('cards/:cardId')
  @RequireProjectPermission(ProjectPermissions.JoinRetro)
  @ApiOkResponse({ standardSchema: retroCardSchema })
  async edit(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentProjectAccess() resolved: ResolvedProjectAccess,
    @Param('sprintNumber') sprintNumber: string,
    @Param('cardId') cardId: string,
    @Body({ schema: updateRetroCardRequestSchema }) body: UpdateRetroCardRequest,
  ): Promise<RetroCard> {
    const card = await this.editRetroCard.execute({
      ...actorOf(user, resolved),
      organizationId: resolved.project.organizationId,
      projectId: resolved.project.id,
      sprintNumber: parseSprintNumberParam(sprintNumber),
      cardId,
      text: body.text,
    });
    return retroCardSchema.parse(card);
  }

  @Delete('cards/:cardId')
  @HttpCode(204)
  @RequireProjectPermission(ProjectPermissions.JoinRetro)
  @ApiNoContentResponse()
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentProjectAccess() resolved: ResolvedProjectAccess,
    @Param('sprintNumber') sprintNumber: string,
    @Param('cardId') cardId: string,
  ): Promise<void> {
    await this.deleteRetroCard.execute({
      ...actorOf(user, resolved),
      organizationId: resolved.project.organizationId,
      projectId: resolved.project.id,
      sprintNumber: parseSprintNumberParam(sprintNumber),
      cardId,
    });
  }
}
