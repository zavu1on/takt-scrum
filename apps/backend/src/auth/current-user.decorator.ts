import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { Auth } from './create-auth.js';

type SessionData = NonNullable<Awaited<ReturnType<Auth['api']['getSession']>>>;

/** The user and the session that `SessionGuard` put on the request. */
export type AuthenticatedUser = SessionData['user'];
export type AuthenticatedSession = SessionData['session'];

export type RequestWithSession = Request & {
  authUser?: AuthenticatedUser;
  authSession?: AuthenticatedSession;
};

/** Injects the authenticated user into a controller method. Not available on public routes. */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const user = ctx.switchToHttp().getRequest<RequestWithSession>().authUser;
  if (user === undefined) {
    throw new Error('@CurrentUser() was used on a route without SessionGuard');
  }
  return user;
});

/** Injects the current session into a controller method. Not available on public routes. */
export const CurrentSession = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const session = ctx.switchToHttp().getRequest<RequestWithSession>().authSession;
  if (session === undefined) {
    throw new Error('@CurrentSession() was used on a route without SessionGuard');
  }
  return session;
});
