/** The lock of a project row. Owned by the projects context. */
export abstract class ProjectLock {
  /**
   * Takes a shared lock on the project until the end of the transaction. A completion takes it
   * first, because a new sprint refers to the project and the removal of a member locks it.
   */
  abstract holdShared(organizationId: string, projectId: string): Promise<void>;
}
