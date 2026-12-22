import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import type { ServerClock } from './server-clock.js';

export const REQUEST_TIME_HEADER = 'x-takt-now';

// Only UTC with `Z`: a time without a timezone would mean a different moment on each machine.
const requestTimeSchema = z.iso.datetime();

/** Makes the time from the header the current time of the request. */
export function requestTimeMiddleware(clock: ServerClock) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const header = req.headers[REQUEST_TIME_HEADER];
    if (header === undefined) return next();
    const parsed = requestTimeSchema.safeParse(header);
    if (!parsed.success) {
      return next(new BadRequestException('X-Takt-Now must be an ISO 8601 moment in UTC'));
    }
    clock.runAt(new Date(parsed.data), () => next());
  };
}
