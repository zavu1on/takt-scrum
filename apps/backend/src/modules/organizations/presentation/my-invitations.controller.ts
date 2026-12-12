import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type IncomingInvitationResponse,
  type OrganizationResponse,
  incomingInvitationsResponseSchema,
  organizationResponseSchema,
} from '@takt/contracts';
import { type AuthenticatedUser, CurrentUser } from '../../../auth/current-user.decorator.js';
import { AcceptInvitationUseCase } from '../application/use-cases/accept-invitation.use-case.js';
import { DeclineInvitationUseCase } from '../application/use-cases/decline-invitation.use-case.js';
import { ListIncomingInvitationsUseCase } from '../application/use-cases/list-incoming-invitations.use-case.js';
import { invitationIdOf } from './invitation-id.js';
import { logoUrl, toOrganizationResponse } from './organization.mapper.js';

/** The invitations that wait for the signed in user. */
@ApiTags('my-invitations')
@Controller('me/invitations')
export class MyInvitationsController {
  constructor(
    private readonly listIncoming: ListIncomingInvitationsUseCase,
    private readonly acceptInvitation: AcceptInvitationUseCase,
    private readonly declineInvitation: DeclineInvitationUseCase,
  ) {}

  @Get()
  @ApiOkResponse({ standardSchema: incomingInvitationsResponseSchema })
  async list(@CurrentUser() user: AuthenticatedUser): Promise<IncomingInvitationResponse[]> {
    const views = await this.listIncoming.execute({ user });
    return incomingInvitationsResponseSchema.parse(
      views.map(({ invitation, organization, invitedByName }) => ({
        id: invitation.id,
        organization: {
          name: organization.name.value,
          slug: organization.slug.value,
          logoUrl: logoUrl(organization),
        },
        role: invitation.role,
        invitedByName,
        expiresAt: invitation.expiresAt.toISOString(),
      })),
    );
  }

  @Post(':invitationId/accept')
  @HttpCode(200)
  @ApiOkResponse({ standardSchema: organizationResponseSchema })
  async accept(
    @CurrentUser() user: AuthenticatedUser,
    @Param('invitationId') invitationId: string,
  ): Promise<OrganizationResponse> {
    const { organization, membership } = await this.acceptInvitation.execute({
      user,
      ref: { invitationId: invitationIdOf(invitationId) },
    });
    return toOrganizationResponse(organization, membership);
  }

  @Post(':invitationId/decline')
  @HttpCode(204)
  @ApiNoContentResponse()
  async decline(
    @CurrentUser() user: AuthenticatedUser,
    @Param('invitationId') invitationId: string,
  ): Promise<void> {
    await this.declineInvitation.execute({
      user,
      ref: { invitationId: invitationIdOf(invitationId) },
    });
  }
}
