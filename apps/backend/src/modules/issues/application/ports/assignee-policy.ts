/** Tells whether a user may be the assignee of issues of a project. Owned by the projects context. */
export abstract class AssigneePolicy {
  /**
   * Also keeps the project from losing the user as a member until the end of the transaction.
   * @returns whether the user is a Lead or a Member of the project
   */
  abstract isEligible(organizationId: string, projectId: string, userId: string): Promise<boolean>;
}
