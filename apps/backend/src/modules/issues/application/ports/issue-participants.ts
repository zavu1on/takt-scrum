/** What the issues context needs to know about the people of a project and an organization. */
export abstract class IssueParticipants {
  /**
   * @returns the users among `userIds` who are explicit members of the project with an active
   * membership, in the order of `userIds`, without repeats
   */
  abstract projectMembersAmong(
    organizationId: string,
    projectId: string,
    userIds: readonly string[],
  ): Promise<string[]>;

  /** @returns the users among `userIds` who have an active membership in the organization */
  abstract activeMembersAmong(
    organizationId: string,
    userIds: readonly string[],
  ): Promise<string[]>;
}
