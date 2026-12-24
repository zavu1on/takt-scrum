import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type CheckIn,
  type CheckInDraftResponse,
  type CreateCheckInRequest,
  type MyCheckInResponse,
  checkInDraftResponseSchema,
  checkInSchema,
  createCheckInRequestSchema,
  myCheckInResponseSchema,
} from '@takt/contracts';
import { CurrentUser, type AuthenticatedUser } from '../../../auth/current-user.decorator.js';
import type { ActiveMembership } from '../../organizations/application/ports/membership-lookup.js';
import { CurrentMembership } from '../../organizations/presentation/organization-access.decorators.js';
import type { ResolvedProjectAccess } from '../../projects/application/use-cases/resolve-project-access.use-case.js';
import { ProjectPermissions } from '../../projects/domain/project-access.js';
import {
  CurrentProjectAccess,
  ProjectRoute,
  RequireProjectPermission,
} from '../../projects/presentation/project-access.decorators.js';
import { GetCheckInDraftUseCase } from '../application/use-cases/get-check-in-draft.use-case.js';
import { GetMyCheckInUseCase } from '../application/use-cases/get-my-check-in.use-case.js';
import { SendCheckInUseCase } from '../application/use-cases/send-check-in.use-case.js';
import { toCheckInBody, toCheckInDraftBody, toMyCheckInBody } from './check-in.mapper.js';

@ApiTags('check-ins')
@Controller('organizations/:orgId/projects/:projectKey/sprints/:sprintId/check-ins')
@ProjectRoute()
@RequireProjectPermission(ProjectPermissions.CheckIn)
export class CheckInsController {
  constructor(
    private readonly sendCheckIn: SendCheckInUseCase,
    private readonly getMyCheckIn: GetMyCheckInUseCase,
    private readonly getDraft: GetCheckInDraftUseCase,
  ) {}

  @Get('mine')
  @ApiOkResponse({ standardSchema: myCheckInResponseSchema })
  async mine(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentMembership() actor: ActiveMembership,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('sprintId') sprintId: string,
  ): Promise<MyCheckInResponse> {
    const mine = await this.getMyCheckIn.execute({
      organizationId: project.organizationId,
      membershipId: actor.membershipId,
      projectId: project.id,
      projectKey: project.key.value,
      sprintId,
      userId: user.id,
    });
    return toMyCheckInBody(mine);
  }

  @Get('draft')
  @ApiOkResponse({ standardSchema: checkInDraftResponseSchema })
  async draft(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentMembership() actor: ActiveMembership,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('sprintId') sprintId: string,
  ): Promise<CheckInDraftResponse> {
    const issues = await this.getDraft.execute({
      organizationId: project.organizationId,
      membershipId: actor.membershipId,
      projectId: project.id,
      projectKey: project.key.value,
      sprintId,
      userId: user.id,
    });
    return toCheckInDraftBody(issues);
  }

  @Post()
  @ApiCreatedResponse({ standardSchema: checkInSchema })
  async send(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentMembership() actor: ActiveMembership,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('sprintId') sprintId: string,
    @Body({ schema: createCheckInRequestSchema }) body: CreateCheckInRequest,
  ): Promise<CheckIn> {
    const { checkIn, linkedIssues } = await this.sendCheckIn.execute({
      ...body,
      organizationId: project.organizationId,
      membershipId: actor.membershipId,
      projectId: project.id,
      projectKey: project.key.value,
      sprintId,
      userId: user.id,
    });
    return toCheckInBody(checkIn, linkedIssues);
  }
}
