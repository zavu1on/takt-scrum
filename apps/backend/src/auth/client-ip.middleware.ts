import type { NextFunction, Request, Response } from 'express';

/**
 * Better Auth reads the client IP only from headers, and a client can fake them.
 * This middleware replaces `x-forwarded-for` with the real socket address.
 */
export function clientIpMiddleware(req: Request, _res: Response, next: NextFunction) {
  const address = req.socket.remoteAddress;
  if (address === undefined) {
    delete req.headers['x-forwarded-for'];
  } else {
    req.headers['x-forwarded-for'] = address;
  }
  next();
}
