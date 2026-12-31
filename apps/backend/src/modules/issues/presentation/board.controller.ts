import { Body, Controller, Get, HttpCode, Param, Put } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type BoardResponse,
  type MoveIssueOnBoardRequest,
  boardResponseSchema,
  moveIssueOnBoardRequestSchema,
} from '@takt/contracts';
import { type AuthenticatedUser, CurrentUser } from '../../../auth/current-user.decorator.js';
import { LiveReadThrottle } from '../../../common/live-read-throttle.js';
import type { ActiveMembership } from '../../organizations/application/ports/membership-lookup.js';
import { CurrentMembership } from '../../organizations/presentation/organization-access.decorators.js';
import type { ResolvedProjectAccess } from '../../projects/application/use-cases/resolve-project-access.use-case.js';
import { ProjectPermissions } from '../../projects/domain/project-access.js';
import {
  CurrentProjectAccess,
  ProjectRoute,
  RequireProjectPermission,
} from '../../projects/presentation/project-access.decorators.js';
import { GetBoardUseCase } from '../application/use-cases/get-board.use-case.js';
import { MoveIssueOnBoardUseCase } from '../application/use-cases/move-issue-on-board.use-case.js';
import type { BoardStatus } from '../domain/issue-enums.js';
import { toBoardResponse } from './board.mapper.js';

@ApiTags('board')
@Controller('organizations/:orgId/projects/:projectKey')
@ProjectRoute()
export class BoardController {
  constructor(
    private readonly getBoard: GetBoardUseCase,
    private readonly moveOnBoard: MoveIssueOnBoardUseCase,
  ) {}

  @Get('board')
  @LiveReadThrottle()
  @ApiOkResponse({ standardSchema: boardResponseSchema })
  async board(
    @CurrentMembership() actor: ActiveMembership,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
  ): Promise<BoardResponse> {
    const board = await this.getBoard.execute({
      projectId: project.id,
      organizationId: project.organizationId,
      membershipId: actor.membershipId,
    });
    return toBoardResponse(board, project.key.value);
  }

  @Put('issues/:issueRef/board-status')
  @HttpCode(204)
  @RequireProjectPermission(ProjectPermissions.MoveIssues)
  @ApiNoContentResponse()
  async move(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentProjectAccess() { project }: ResolvedProjectAccess,
    @Param('issueRef') issueRef: string,
    @Body({ schema: moveIssueOnBoardRequestSchema }) body: MoveIssueOnBoardRequest,
  ): Promise<void> {
    await this.moveOnBoard.execute({
      organizationId: project.organizationId,
      projectId: project.id,
      projectKey: project.key.value,
      ref: issueRef,
      // The contract and the domain enums hold the same literal values.
      status: body.status as BoardStatus,
      actorUserId: user.id,
    });
  }
}
