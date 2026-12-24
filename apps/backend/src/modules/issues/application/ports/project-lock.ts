/** The lock of a project row. Owned by the projects context. */
export abstract class ProjectLock {
  /**
   * Takes a shared lock on the project until the end of the transaction. A change of issues takes
   * it before the issue row, because removing a project member locks the project first.
   */
  abstract holdShared(organizationId: string, projectId: string): Promise<void>;
}
