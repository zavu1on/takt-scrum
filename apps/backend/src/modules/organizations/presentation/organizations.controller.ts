import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type CreateOrganizationRequest,
  type TransferOwnershipRequest,
  type MyOrganizationsResponse,
  type OrganizationResponse,
  type SlugAvailabilityResponse,
  type UpdateOrganizationRequest,
  createOrganizationRequestSchema,
  myOrganizationsResponseSchema,
  organizationResponseSchema,
  slugAvailabilityResponseSchema,
  transferOwnershipRequestSchema,
  updateOrganizationRequestSchema,
} from '@takt/contracts';
import { z } from 'zod';
import { type AuthenticatedUser, CurrentUser } from '../../../auth/current-user.decorator.js';
import { CheckSlugAvailabilityUseCase } from '../application/use-cases/check-slug-availability.use-case.js';
import type { ActiveMembership } from '../application/ports/membership-lookup.js';
import { CreateOrganizationUseCase } from '../application/use-cases/create-organization.use-case.js';
import { GetOrganizationUseCase } from '../application/use-cases/get-organization.use-case.js';
import { LeaveOrganizationUseCase } from '../application/use-cases/leave-organization.use-case.js';
import { ListMyOrganizationsUseCase } from '../application/use-cases/list-my-organizations.use-case.js';
import { RecordVisitUseCase } from '../application/use-cases/record-visit.use-case.js';
import { RemoveOrganizationLogoUseCase } from '../application/use-cases/remove-organization-logo.use-case.js';
import { TransferOwnershipUseCase } from '../application/use-cases/transfer-ownership.use-case.js';
import { UpdateOrganizationSettingsUseCase } from '../application/use-cases/update-organization-settings.use-case.js';
import { UploadOrganizationLogoUseCase } from '../application/use-cases/upload-organization-logo.use-case.js';
import { InvalidLogoImageError } from '../domain/organizations.errors.js';
import {
  CurrentMembership,
  OrganizationRoute,
  RequireRoles,
} from './organization-access.decorators.js';
import { OrganizationLogoUploadInterceptor } from './organization-logo-upload.interceptor.js';
import { OrganizationRoles } from '../domain/organization-roles.js';
import { toMyOrganizationsResponse, toOrganizationResponse } from './organization.mapper.js';

// The slug format is checked by the domain, so a wrong slug gets the code INVALID_SLUG
// instead of a generic validation error.
const createBodySchema = createOrganizationRequestSchema.extend({ slug: z.string() });
const updateBodySchema = z
  .strictObject({ ...updateOrganizationRequestSchema.shape, slug: z.string().optional() })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'At least one field is required',
  });
const slugAvailabilityQuerySchema = z.object({
  slug: z.string(),
  organizationId: z.uuid().optional(),
});

@ApiTags('organizations')
@Controller('organizations')
export class OrganizationsController {
  constructor(
    private readonly createOrganization: CreateOrganizationUseCase,
    private readonly checkSlugAvailability: CheckSlugAvailabilityUseCase,
    private readonly listMyOrganizations: ListMyOrganizationsUseCase,
    private readonly getOrganization: GetOrganizationUseCase,
    private readonly updateSettings: UpdateOrganizationSettingsUseCase,
    private readonly recordVisit: RecordVisitUseCase,
    private readonly uploadLogo: UploadOrganizationLogoUseCase,
    private readonly removeLogo: RemoveOrganizationLogoUseCase,
    private readonly leaveOrganization: LeaveOrganizationUseCase,
    private readonly transferOwnership: TransferOwnershipUseCase,
  ) {}

  @Get()
  @ApiOkResponse({ standardSchema: myOrganizationsResponseSchema })
  async list(@CurrentUser() user: AuthenticatedUser): Promise<MyOrganizationsResponse> {
    return toMyOrganizationsResponse(await this.listMyOrganizations.execute({ userId: user.id }));
  }

  @Post()
  @ApiCreatedResponse({ standardSchema: organizationResponseSchema })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: createBodySchema }) body: CreateOrganizationRequest,
  ): Promise<OrganizationResponse> {
    const organization = await this.createOrganization.execute({ userId: user.id, ...body });
    return toOrganizationResponse(organization, organization.membershipOf(user.id)!);
  }

  @Get('slug-availability')
  @ApiOkResponse({ standardSchema: slugAvailabilityResponseSchema })
  checkSlug(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: slugAvailabilityQuerySchema }) query: z.infer<
      typeof slugAvailabilityQuerySchema
    >,
  ): Promise<SlugAvailabilityResponse> {
    return this.checkSlugAvailability.execute({ userId: user.id, ...query });
  }

  @Get(':orgId')
  @OrganizationRoute()
  @ApiOkResponse({ standardSchema: organizationResponseSchema })
  async get(@CurrentMembership() actor: ActiveMembership): Promise<OrganizationResponse> {
    const { organization, membership } = await this.getOrganization.execute(actor);
    return toOrganizationResponse(organization, membership);
  }

  @Patch(':orgId')
  @OrganizationRoute()
  @RequireRoles(OrganizationRoles.Owner, OrganizationRoles.Admin)
  @ApiOkResponse({ standardSchema: organizationResponseSchema })
  async update(
    @CurrentMembership() actor: ActiveMembership,
    @Body({ schema: updateBodySchema }) body: UpdateOrganizationRequest,
  ): Promise<OrganizationResponse> {
    const { organization, membership } = await this.updateSettings.execute({ ...actor, ...body });
    return toOrganizationResponse(organization, membership);
  }

  @Put(':orgId/visit')
  @OrganizationRoute()
  @HttpCode(204)
  async visit(@CurrentMembership() actor: ActiveMembership): Promise<void> {
    await this.recordVisit.execute(actor);
  }

  @Put(':orgId/logo')
  @OrganizationRoute()
  @RequireRoles(OrganizationRoles.Owner, OrganizationRoles.Admin)
  @UseInterceptors(OrganizationLogoUploadInterceptor)
  @ApiOkResponse({ standardSchema: organizationResponseSchema })
  async putLogo(
    @CurrentMembership() actor: ActiveMembership,
    @UploadedFile() file: { buffer: Buffer } | undefined,
  ): Promise<OrganizationResponse> {
    if (file === undefined) throw new InvalidLogoImageError('The "file" field is required');
    const { organization, membership } = await this.uploadLogo.execute({
      ...actor,
      file: file.buffer,
    });
    return toOrganizationResponse(organization, membership);
  }

  @Delete(':orgId/logo')
  @OrganizationRoute()
  @RequireRoles(OrganizationRoles.Owner, OrganizationRoles.Admin)
  @ApiOkResponse({ standardSchema: organizationResponseSchema })
  async deleteLogo(@CurrentMembership() actor: ActiveMembership): Promise<OrganizationResponse> {
    const { organization, membership } = await this.removeLogo.execute(actor);
    return toOrganizationResponse(organization, membership);
  }

  @Post(':orgId/leave')
  @OrganizationRoute()
  @HttpCode(204)
  async leave(@CurrentMembership() actor: ActiveMembership): Promise<void> {
    await this.leaveOrganization.execute(actor);
  }

  @Post(':orgId/ownership-transfer')
  @OrganizationRoute()
  @RequireRoles(OrganizationRoles.Owner)
  @HttpCode(200)
  @ApiOkResponse({ standardSchema: organizationResponseSchema })
  async transfer(
    @CurrentMembership() actor: ActiveMembership,
    @Body({ schema: transferOwnershipRequestSchema }) body: TransferOwnershipRequest,
  ): Promise<OrganizationResponse> {
    const { organization, membership } = await this.transferOwnership.execute({
      ...actor,
      targetMembershipId: body.membershipId,
    });
    return toOrganizationResponse(organization, membership);
  }
}
