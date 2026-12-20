import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  ISSUE_SEARCH_LIMIT,
  type IssueSearchQuery,
  type IssueSearchResponse,
  issueSearchQuerySchema,
  issueSearchResponseSchema,
} from '@takt/contracts';
import type { ActiveMembership } from '../../organizations/application/ports/membership-lookup.js';
import {
  CurrentMembership,
  OrganizationRoute,
} from '../../organizations/presentation/organization-access.decorators.js';
import { SearchIssuesUseCase } from '../application/use-cases/search-issues.use-case.js';
import { toIssueSearchResponse } from './issue-search.mapper.js';

@ApiTags('issues')
@Controller('organizations/:orgId/issues')
@OrganizationRoute()
export class IssueSearchController {
  constructor(private readonly searchIssues: SearchIssuesUseCase) {}

  @Get('search')
  @ApiOkResponse({ standardSchema: issueSearchResponseSchema })
  async search(
    @CurrentMembership() actor: ActiveMembership,
    @Query({ schema: issueSearchQuerySchema }) query: IssueSearchQuery,
  ): Promise<IssueSearchResponse> {
    const hits = await this.searchIssues.execute({
      organizationId: actor.organizationId,
      text: query.q,
      limit: ISSUE_SEARCH_LIMIT,
    });
    return toIssueSearchResponse(hits);
  }
}
