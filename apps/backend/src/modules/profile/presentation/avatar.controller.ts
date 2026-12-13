import {
  Controller,
  Delete,
  Get,
  Param,
  Put,
  Res,
  StreamableFile,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type CurrentUserResponse, currentUserResponseSchema } from '@takt/contracts';
import type { Response } from 'express';
import { type AuthenticatedUser, CurrentUser } from '../../../auth/current-user.decorator.js';
import { GetAvatarUseCase } from '../application/use-cases/get-avatar.use-case.js';
import { RemoveAvatarUseCase } from '../application/use-cases/remove-avatar.use-case.js';
import { UploadAvatarUseCase } from '../application/use-cases/upload-avatar.use-case.js';
import { InvalidAvatarImageError } from '../domain/profile.errors.js';
import { AvatarUploadInterceptor } from './avatar-upload.interceptor.js';
import { toCurrentUserResponse } from './current-user.mapper.js';

/** The avatar address changes on every upload, so a client may keep the file for a year. */
const AVATAR_HEADERS = {
  'Content-Type': 'image/webp',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'private, max-age=31536000, immutable',
  'Content-Security-Policy': "default-src 'none'",
};

@ApiTags('profile')
@Controller()
export class AvatarController {
  constructor(
    private readonly uploadAvatar: UploadAvatarUseCase,
    private readonly removeAvatar: RemoveAvatarUseCase,
    private readonly getAvatar: GetAvatarUseCase,
  ) {}

  @Put('me/avatar')
  @UseInterceptors(AvatarUploadInterceptor)
  @ApiOkResponse({ standardSchema: currentUserResponseSchema })
  async upload(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: { buffer: Buffer } | undefined,
  ): Promise<CurrentUserResponse> {
    if (file === undefined) {
      throw new InvalidAvatarImageError('The "file" field is required');
    }
    const profile = await this.uploadAvatar.execute({ userId: user.id, file: file.buffer });
    return toCurrentUserResponse(profile, user.emailVerified);
  }

  @Delete('me/avatar')
  @ApiOkResponse({ standardSchema: currentUserResponseSchema })
  async remove(@CurrentUser() user: AuthenticatedUser): Promise<CurrentUserResponse> {
    const profile = await this.removeAvatar.execute({ userId: user.id });
    return toCurrentUserResponse(profile, user.emailVerified);
  }

  @Get('avatars/:avatarId')
  async serve(
    @Param('avatarId') avatarId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const object = await this.getAvatar.execute({ avatarId });
    res.set(AVATAR_HEADERS);
    return new StreamableFile(object.body, { length: object.size });
  }
}
