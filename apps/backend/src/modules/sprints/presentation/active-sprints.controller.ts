import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type ActiveSprintsResponse, activeSprintsResponseSchema } from '@takt/contracts';
import type { ActiveMembership } from '../../organizations/application/ports/membership-lookup.js';
import {
  CurrentMembership,
  OrganizationRoute,
} from '../../organizations/presentation/organization-access.decorators.js';
import { GetActiveSprintCardsUseCase } from '../application/use-cases/get-active-sprint-cards.use-case.js';
import { toActiveSprintsBody } from './sprint.mapper.js';

/** The active sprints of all projects of an organization, for its home. */
@ApiTags('sprints')
@Controller('organizations/:orgId/active-sprints')
@OrganizationRoute()
export class ActiveSprintsController {
  constructor(private readonly getCards: GetActiveSprintCardsUseCase) {}

  @Get()
  @ApiOkResponse({ standardSchema: activeSprintsResponseSchema })
  async list(@CurrentMembership() actor: ActiveMembership): Promise<ActiveSprintsResponse> {
    const cards = await this.getCards.execute({
      organizationId: actor.organizationId,
      membershipId: actor.membershipId,
    });
    return toActiveSprintsBody(cards);
  }
}
