import { InvitationLinks } from '../application/ports/invitation-links.js';

/** Fake links on a fixed host. */
export class FakeInvitationLinks extends InvitationLinks {
  linkFor(token: string): string {
    return `https://takt.test/invite/${token}`;
  }
}
