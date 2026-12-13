import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type InvitationLinkResponse,
  type InviteMembersRequest,
  type SentInvitationResponse,
  type SentInvitationsResponse,
  invitationLinkResponseSchema,
  inviteMembersRequestSchema,
  sentInvitationResponseSchema,
  sentInvitationsResponseSchema,
} from '@takt/contracts';
import type { ActiveMembership } from '../application/ports/membership-lookup.js';
import { GetInvitationLinkUseCase } from '../application/use-cases/get-invitation-link.use-case.js';
import { InviteMembersUseCase } from '../application/use-cases/invite-members.use-case.js';
import { ListSentInvitationsUseCase } from '../application/use-cases/list-sent-invitations.use-case.js';
import { ResendInvitationUseCase } from '../application/use-cases/resend-invitation.use-case.js';
import { RevokeInvitationUseCase } from '../application/use-cases/revoke-invitation.use-case.js';
import type { SentInvitationView } from '../application/use-cases/sent-invitation-view.js';
import type { OrganizationRoles } from '../domain/organization-roles.js';
import { OrganizationRoles as Roles } from '../domain/organization-roles.js';
import { invitationIdOf } from './invitation-id.js';
import {
  CurrentMembership,
  OrganizationRoute,
  RequireRoles,
} from './organization-access.decorators.js';

const toSentInvitationResponse = ({
  invitation,
  status,
  invitedByName,
}: SentInvitationView): SentInvitationResponse =>
  sentInvitationResponseSchema.parse({
    id: invitation.id,
    email: invitation.email,
    role: invitation.role,
    status,
    invitedByName,
    sentAt: invitation.sentAt.toISOString(),
    expiresAt: invitation.expiresAt.toISOString(),
  });

@ApiTags('organization-invitations')
@Controller('organizations/:orgId/invitations')
export class OrganizationInvitationsController {
  constructor(
    private readonly inviteMembers: InviteMembersUseCase,
    private readonly listSentInvitations: ListSentInvitationsUseCase,
    private readonly resendInvitation: ResendInvitationUseCase,
    private readonly revokeInvitation: RevokeInvitationUseCase,
    private readonly getInvitationLink: GetInvitationLinkUseCase,
  ) {}

  @Get()
  @OrganizationRoute()
  @RequireRoles(Roles.Owner, Roles.Admin)
  @ApiOkResponse({ standardSchema: sentInvitationsResponseSchema })
  async list(@CurrentMembership() actor: ActiveMembership): Promise<SentInvitationsResponse> {
    const views = await this.listSentInvitations.execute(actor);
    return sentInvitationsResponseSchema.parse(views.map(toSentInvitationResponse));
  }

  @Post()
  @OrganizationRoute()
  @RequireRoles(Roles.Owner, Roles.Admin)
  @ApiCreatedResponse({ standardSchema: sentInvitationsResponseSchema })
  async invite(
    @CurrentMembership() actor: ActiveMembership,
    @Body({ schema: inviteMembersRequestSchema }) body: InviteMembersRequest,
  ): Promise<SentInvitationsResponse> {
    const views = await this.inviteMembers.execute({
      ...actor,
      emails: body.emails,
      role: body.role as OrganizationRoles,
    });
    return sentInvitationsResponseSchema.parse(views.map(toSentInvitationResponse));
  }

  @Post(':invitationId/resend')
  @OrganizationRoute()
  @RequireRoles(Roles.Owner, Roles.Admin)
  @HttpCode(200)
  @ApiOkResponse({ standardSchema: sentInvitationResponseSchema })
  async resend(
    @CurrentMembership() actor: ActiveMembership,
    @Param('invitationId') invitationId: string,
  ): Promise<SentInvitationResponse> {
    const view = await this.resendInvitation.execute({
      ...actor,
      invitationId: invitationIdOf(invitationId),
    });
    return toSentInvitationResponse(view);
  }

  @Post(':invitationId/revoke')
  @OrganizationRoute()
  @RequireRoles(Roles.Owner, Roles.Admin)
  @HttpCode(200)
  @ApiOkResponse({ standardSchema: sentInvitationResponseSchema })
  async revoke(
    @CurrentMembership() actor: ActiveMembership,
    @Param('invitationId') invitationId: string,
  ): Promise<SentInvitationResponse> {
    const view = await this.revokeInvitation.execute({
      ...actor,
      invitationId: invitationIdOf(invitationId),
    });
    return toSentInvitationResponse(view);
  }

  @Get(':invitationId/link')
  @OrganizationRoute()
  @RequireRoles(Roles.Owner, Roles.Admin)
  @ApiOkResponse({ standardSchema: invitationLinkResponseSchema })
  async link(
    @CurrentMembership() actor: ActiveMembership,
    @Param('invitationId') invitationId: string,
  ): Promise<InvitationLinkResponse> {
    const url = await this.getInvitationLink.execute({
      ...actor,
      invitationId: invitationIdOf(invitationId),
    });
    return invitationLinkResponseSchema.parse({ url });
  }
}
