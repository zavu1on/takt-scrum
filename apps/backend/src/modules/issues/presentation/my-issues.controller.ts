import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type MyIssuesResponse, myIssuesResponseSchema } from '@takt/contracts';
import { type AuthenticatedUser, CurrentUser } from '../../../auth/current-user.decorator.js';
import type { ActiveMembership } from '../../organizations/application/ports/membership-lookup.js';
import {
  CurrentMembership,
  OrganizationRoute,
} from '../../organizations/presentation/organization-access.decorators.js';
import { ListMyIssuesUseCase } from '../application/use-cases/list-my-issues.use-case.js';
import { toMyIssuesResponse } from './my-issues.mapper.js';

/** The open issues of the current user in all projects of an organization, for its home. */
@ApiTags('issues')
@Controller('organizations/:orgId/my-issues')
@OrganizationRoute()
export class MyIssuesController {
  constructor(private readonly listMyIssues: ListMyIssuesUseCase) {}

  @Get()
  @ApiOkResponse({ standardSchema: myIssuesResponseSchema })
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentMembership() actor: ActiveMembership,
  ): Promise<MyIssuesResponse> {
    const issues = await this.listMyIssues.execute({
      organizationId: actor.organizationId,
      membershipId: actor.membershipId,
      userId: user.id,
    });
    return toMyIssuesResponse(issues);
  }
}
