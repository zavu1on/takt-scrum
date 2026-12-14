import { Injectable } from '@nestjs/common';

/** Memberships of one organization that became `removed` in one action. */
export interface MemberDeparture {
  organizationId: string;
  membershipIds: string[];
  /** The users of the memberships, in the same order. */
  userIds: string[];
  /** The user who caused the departure: whoever removed the member, or the member who left. */
  actorUserId: string;
}

export type MemberDepartureHandler = (departure: MemberDeparture) => Promise<void>;

/**
 * The only way for other contexts to learn that members left an organization. Handlers run inside
 * the transaction of the departure, so an error in a handler rolls the departure back.
 */
@Injectable()
export class MemberDepartureHandlers {
  private readonly handlers: MemberDepartureHandler[] = [];

  register(handler: MemberDepartureHandler): void {
    this.handlers.push(handler);
  }

  /** Calls the handlers one by one. */
  async notify(departure: MemberDeparture): Promise<void> {
    for (const handler of this.handlers) {
      await handler(departure);
    }
  }
}
