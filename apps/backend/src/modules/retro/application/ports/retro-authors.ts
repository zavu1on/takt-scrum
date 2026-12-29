/** An author of a card, as the board shows them. */
export interface RetroAuthor {
  userId: string;
  name: string;
  avatarUrl: string | null;
}

/** Reads the authors of cards. */
export abstract class RetroAuthors {
  /** @returns the users with the ids; a deleted account is left out */
  abstract findByIds(ids: readonly string[]): Promise<RetroAuthor[]>;

  /** @returns those of the users who are active members of the organization, in one read */
  abstract activeMembersAmong(
    organizationId: string,
    userIds: readonly string[],
  ): Promise<string[]>;
}
