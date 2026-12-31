import { Body, Controller, Post, UseFilters } from '@nestjs/common';
import { ApiBody, type ApiBodyOptions, ApiCreatedResponse, ApiTags } from '@nestjs/swagger';
import {
  type ExampleProjectResponse,
  createExampleProjectRequestSchema,
  exampleProjectResponseSchema,
} from '@takt/contracts';
import { type AuthenticatedUser, CurrentUser } from '../../../auth/current-user.decorator.js';
import type { ActiveMembership } from '../../organizations/application/ports/membership-lookup.js';
import { OrganizationRoles } from '../../organizations/domain/organization-roles.js';
import {
  CurrentMembership,
  OrganizationRoute,
} from '../../organizations/presentation/organization-access.decorators.js';
import type { ExampleCreatorRole } from '../application/ports/example-projects.js';
import { CreateExampleProjectUseCase } from '../application/use-cases/create-example-project.use-case.js';
import type { ExampleLocales } from '../domain/example-backlog.js';
import {
  InvalidExampleRequestException,
  InvalidExampleRequestFilter,
} from './invalid-example-request.js';

const CREATOR_ROLES: Record<OrganizationRoles, ExampleCreatorRole> = {
  [OrganizationRoles.Owner]: 'owner',
  [OrganizationRoles.Admin]: 'admin',
  [OrganizationRoles.Member]: 'member',
};

// `@Body` has no schema here, so Swagger gets it from `@ApiBody`. The conversion is the one that
// Swagger itself applies to `@Body({ schema })`.
const REQUEST_BODY_SCHEMA = createExampleProjectRequestSchema['~standard'].jsonSchema.input({
  target: 'openapi-3.0',
}) as Extract<ApiBodyOptions, { schema: unknown }>['schema'];

@ApiTags('projects')
@Controller('organizations/:orgId/projects/example')
@OrganizationRoute()
export class ExampleProjectController {
  constructor(private readonly createExample: CreateExampleProjectUseCase) {}

  @Post()
  @UseFilters(InvalidExampleRequestFilter)
  @ApiBody({ required: true, schema: REQUEST_BODY_SCHEMA })
  @ApiCreatedResponse({ standardSchema: exampleProjectResponseSchema })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentMembership() actor: ActiveMembership,
    // The body is checked here: the global pipe answers without a `code`, and this route
    // answers `VALIDATION_ERROR`.
    @Body() body: unknown,
  ): Promise<ExampleProjectResponse> {
    const request = createExampleProjectRequestSchema.safeParse(body);
    if (!request.success) {
      throw new InvalidExampleRequestException('The body must be { locale: "ru" | "en" }');
    }
    return this.createExample.execute({
      organizationId: actor.organizationId,
      membershipId: actor.membershipId,
      organizationRole: CREATOR_ROLES[actor.role],
      userId: user.id,
      // The contract and the domain enum hold the same literal values.
      locale: request.data.locale as ExampleLocales,
    });
  }
}
