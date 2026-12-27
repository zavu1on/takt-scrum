import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type TodayCheckInsResponse, todayCheckInsResponseSchema } from '@takt/contracts';
import { CurrentUser, type AuthenticatedUser } from '../../../auth/current-user.decorator.js';
import type { ActiveMembership } from '../../organizations/application/ports/membership-lookup.js';
import {
  CurrentMembership,
  OrganizationRoute,
} from '../../organizations/presentation/organization-access.decorators.js';
import { ListTodayCheckInsUseCase } from '../application/use-cases/list-today-check-ins.use-case.js';
import { toTodayCheckInsBody } from './check-in.mapper.js';

/** The check-in state of the current user in all projects of an organization, for its home. */
@ApiTags('check-ins')
@Controller('organizations/:orgId/check-ins')
@OrganizationRoute()
export class TodayCheckInsController {
  constructor(private readonly listTodayCheckIns: ListTodayCheckInsUseCase) {}

  @Get('today')
  @ApiOkResponse({ standardSchema: todayCheckInsResponseSchema })
  async today(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentMembership() actor: ActiveMembership,
  ): Promise<TodayCheckInsResponse> {
    const sprints = await this.listTodayCheckIns.execute({
      organizationId: actor.organizationId,
      membershipId: actor.membershipId,
      organizationRole: actor.role,
      userId: user.id,
    });
    return toTodayCheckInsBody(sprints);
  }
}
