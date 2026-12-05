import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { fromNodeHeaders } from 'better-auth/node';
import type { Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { AUTH } from './auth.constants.js';
import type { Auth } from './create-auth.js';
import type { RequestWithSession } from './current-user.decorator.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';

/** Requires a valid session on every route that is not marked with `@Public()`. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    private readonly reflector: Reflector,
    private readonly logger: PinoLogger,
  ) {}

  async canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic === true) return true;

    const http = context.switchToHttp();
    const req = http.getRequest<RequestWithSession>();
    const res = http.getResponse<Response>();

    const { headers, response } = await this.auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
      returnHeaders: true,
    });
    // Better Auth renews an old session itself and returns the new cookie here.
    for (const cookie of headers.getSetCookie()) res.append('Set-Cookie', cookie);
    if (response === null) throw new UnauthorizedException();

    req.authUser = response.user;
    req.authSession = response.session;
    this.logger.assign({ user_id: response.user.id });

    return true;
  }
}
