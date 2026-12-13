/** An organization whose Owner cannot delete their account yet. */
export interface BlockingOrganization {
  name: string;
  slug: string;
}

/** What account deletion needs from the organizations of the user. */
export abstract class OrganizationMemberships {
  /** @returns the organizations where the user is the Owner among other active members */
  abstract findBlockingOwnerships(userId: string): Promise<BlockingOrganization[]>;

  /**
   * Marks the organizations where the user is the only active member deleted and removes the
   * user from all the others.
   */
  abstract departAll(userId: string, now: Date): Promise<void>;
}
