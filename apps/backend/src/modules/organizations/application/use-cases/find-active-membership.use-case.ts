import { Injectable } from '@nestjs/common';
import { MembershipLookup } from '../ports/membership-lookup.js';

export interface FindActiveMembershipCommand {
  organizationId: string;
  userId: string;
}

/** Finds the active membership of a user in an organization for other contexts. */
@Injectable()
export class FindActiveMembershipUseCase {
  constructor(private readonly memberships: MembershipLookup) {}

  /** @returns the id of the membership, or `null` when the user is not an active member */
  async execute(command: FindActiveMembershipCommand): Promise<string | null> {
    const membership = await this.memberships.findActive(command.organizationId, command.userId);
    return membership?.membershipId ?? null;
  }
}
