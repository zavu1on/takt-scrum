import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type AuthProvidersResponse, authProvidersResponseSchema } from '@takt/contracts';
import { AppConfig } from '../config/app-config.service.js';
import { Public } from './public.decorator.js';

/** Lives outside `/api/auth/*`, because that whole space belongs to Better Auth. */
@ApiTags('auth')
@Public()
@Controller('auth-providers')
export class AuthProvidersController {
  constructor(private readonly config: AppConfig) {}

  @Get()
  @ApiOkResponse({ standardSchema: authProvidersResponseSchema })
  providers(): AuthProvidersResponse {
    return authProvidersResponseSchema.parse({ github: this.config.github !== null });
  }
}
