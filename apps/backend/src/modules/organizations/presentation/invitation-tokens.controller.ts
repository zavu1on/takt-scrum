import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type InvitationPreviewResponse,
  type InvitationTokenQuery,
  type OrganizationResponse,
  invitationPreviewResponseSchema,
  invitationTokenQuerySchema,
  organizationResponseSchema,
} from '@takt/contracts';
import { type AuthenticatedUser, CurrentUser } from '../../../auth/current-user.decorator.js';
import { Public } from '../../../auth/public.decorator.js';
import { AcceptInvitationUseCase } from '../application/use-cases/accept-invitation.use-case.js';
import { DeclineInvitationUseCase } from '../application/use-cases/decline-invitation.use-case.js';
import { ViewInvitationByTokenUseCase } from '../application/use-cases/view-invitation-by-token.use-case.js';
import { toOrganizationResponse } from './organization.mapper.js';

/** Invitation links: anyone can look at one, only the invited user can answer it. */
@ApiTags('invitations')
@Controller('invitations')
export class InvitationTokensController {
  constructor(
    private readonly viewInvitation: ViewInvitationByTokenUseCase,
    private readonly acceptInvitation: AcceptInvitationUseCase,
    private readonly declineInvitation: DeclineInvitationUseCase,
  ) {}

  @Public()
  @Get()
  @ApiOkResponse({ standardSchema: invitationPreviewResponseSchema })
  async view(
    @Query({ schema: invitationTokenQuerySchema }) query: InvitationTokenQuery,
  ): Promise<InvitationPreviewResponse> {
    const preview = await this.viewInvitation.execute({ token: query.token });
    return invitationPreviewResponseSchema.parse({
      ...preview,
      expiresAt: preview.expiresAt.toISOString(),
    });
  }

  @Post(':token/accept')
  @HttpCode(200)
  @ApiOkResponse({ standardSchema: organizationResponseSchema })
  async accept(
    @CurrentUser() user: AuthenticatedUser,
    @Param('token') token: string,
  ): Promise<OrganizationResponse> {
    const { organization, membership } = await this.acceptInvitation.execute({
      user,
      ref: { token },
    });
    return toOrganizationResponse(organization, membership);
  }

  @Post(':token/decline')
  @HttpCode(204)
  @ApiNoContentResponse()
  async decline(
    @CurrentUser() user: AuthenticatedUser,
    @Param('token') token: string,
  ): Promise<void> {
    await this.declineInvitation.execute({ user, ref: { token } });
  }
}
