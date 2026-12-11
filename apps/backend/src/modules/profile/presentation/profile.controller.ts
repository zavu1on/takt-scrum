import { Body, Controller, Delete, HttpCode, Inject, Patch, Res } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type CurrentUserResponse,
  type DeleteAccountRequest,
  deleteAccountRequestSchema,
  currentUserResponseSchema,
  type UpdateProfileRequest,
  updateProfileRequestSchema,
} from '@takt/contracts';
import type { Response } from 'express';
import { AUTH } from '../../../auth/auth.constants.js';
import type { Auth } from '../../../auth/create-auth.js';
import {
  type AuthenticatedSession,
  type AuthenticatedUser,
  CurrentSession,
  CurrentUser,
} from '../../../auth/current-user.decorator.js';
import { getSessionCookie } from '../../../auth/session-cookie.js';
import { DeleteAccountUseCase } from '../application/use-cases/delete-account.use-case.js';
import { UpdateProfileUseCase } from '../application/use-cases/update-profile.use-case.js';
import type { Locales, Themes } from '../domain/preferences.js';
import { toCurrentUserResponse } from './current-user.mapper.js';

@ApiTags('profile')
@Controller('me')
export class ProfileController {
  constructor(
    private readonly updateProfile: UpdateProfileUseCase,
    private readonly deleteAccount: DeleteAccountUseCase,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  @Patch()
  @ApiOkResponse({ standardSchema: currentUserResponseSchema })
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: updateProfileRequestSchema }) body: UpdateProfileRequest,
  ): Promise<CurrentUserResponse> {
    const profile = await this.updateProfile.execute({
      userId: user.id,
      ...body,
      // The contract schemas and the domain enums hold the same literal values.
      locale: body.locale as Locales | undefined,
      theme: body.theme as Themes | undefined,
    });
    return toCurrentUserResponse(profile, user.emailVerified);
  }

  @Delete()
  @HttpCode(204)
  @ApiNoContentResponse()
  async delete(
    @CurrentUser() user: AuthenticatedUser,
    @CurrentSession() session: AuthenticatedSession,
    @Body({ schema: deleteAccountRequestSchema }) body: DeleteAccountRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.deleteAccount.execute({
      userId: user.id,
      sessionCreatedAt: session.createdAt,
      ...body,
    });
    const { name, attributes } = await getSessionCookie(this.auth);
    // Express ignores `maxAge` here and sets an expiry in the past.
    res.clearCookie(name, attributes);
  }
}
