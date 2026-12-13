import { Injectable } from '@nestjs/common';
import { AppConfig } from '../../../config/app-config.service.js';
import { InvitationLinks } from '../application/ports/invitation-links.js';

/** Links on the address of the frontend. */
@Injectable()
export class AppInvitationLinks extends InvitationLinks {
  constructor(private readonly config: AppConfig) {
    super();
  }

  linkFor(token: string): string {
    return new URL(`/invite/${token}`, this.config.betterAuthUrl).toString();
  }
}
