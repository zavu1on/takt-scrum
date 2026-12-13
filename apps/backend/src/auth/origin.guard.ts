import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { AppConfig } from '../config/app-config.service.js';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const ALLOWED_FETCH_SITES = new Set(['same-origin', 'none']);

/**
 * Blocks cross-site requests that change data (CSRF).
 * A request with neither header does not come from a browser, so it carries no victim cookie.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  private readonly trustedOrigin: string;

  constructor(config: AppConfig) {
    this.trustedOrigin = new URL(config.betterAuthUrl).origin;
  }

  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Request>();
    if (!UNSAFE_METHODS.has(req.method)) return true;

    const origin = req.headers['origin'];
    const fetchSite = req.headers['sec-fetch-site'];
    if (origin !== undefined && origin !== this.trustedOrigin) {
      throw new ForbiddenException('Cross-origin request rejected');
    }
    if (fetchSite !== undefined && !ALLOWED_FETCH_SITES.has(String(fetchSite))) {
      throw new ForbiddenException('Cross-site request rejected');
    }
    return true;
  }
}
