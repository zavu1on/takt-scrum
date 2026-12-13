import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type CurrentUserResponse, currentUserResponseSchema } from '@takt/contracts';
import { type AuthenticatedUser, CurrentUser } from './current-user.decorator.js';

@ApiTags('auth')
@Controller('me')
export class MeController {
  @Get()
  @ApiOkResponse({ standardSchema: currentUserResponseSchema })
  me(@CurrentUser() user: AuthenticatedUser): CurrentUserResponse {
    return currentUserResponseSchema.parse({
      id: user.id,
      email: user.email,
      name: user.name,
      emailVerified: user.emailVerified,
      avatarUrl: user.image ?? null,
      timezone: user.timezone,
      locale: user.locale,
      theme: user.theme,
    });
  }
}
