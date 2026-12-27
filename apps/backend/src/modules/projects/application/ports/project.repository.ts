import type { Project } from '../../domain/project.js';

export interface ProjectKeyRef {
  id: string;
  key: string;
}

/** Storage of `Project` aggregates with their members. */
export abstract class ProjectRepository {
  /** @returns the project of the organization with the key, archived or not, or `null` */
  abstract findByKey(organizationId: string, key: string): Promise<Project | null>;

  /** @returns the keys of those listed projects of any organization that are not archived */
  abstract listKeys(projectIds: readonly string[]): Promise<ProjectKeyRef[]>;

  /** @returns all keys of the organization that start with the prefix, including archived projects */
  abstract takenKeysStartingWith(organizationId: string, prefix: string): Promise<string[]>;

  /**
   * Inserts a new project with its members.
   * @throws ProjectKeyTakenError when another project of the organization has the key
   */
  abstract add(project: Project): Promise<void>;

  /**
   * Like `findByKey`, and locks the project row until the end of the active `UnitOfWork`,
   * so that changes of one project run one after another.
   */
  abstract findByKeyForUpdate(organizationId: string, key: string): Promise<Project | null>;

  /**
   * Finds a project of the organization by id and takes a shared lock on its row until the end of
   * the active `UnitOfWork`, so that its members cannot change while the lock is held.
   * @returns the project, archived or not, or `null`
   */
  abstract findByIdForShare(organizationId: string, projectId: string): Promise<Project | null>;

  /**
   * Locks every project row of the organization until the end of the active `UnitOfWork`, so that
   * changes of any project wait, then loads the projects that have any of the memberships as members.
   * All projects are locked, not only the loaded ones, because a parallel add may insert a member
   * into any project and its row becomes visible only after the lock is taken.
   * @returns the projects of the organization, archived or not, with the current members
   */
  abstract findByMembershipsForUpdate(
    organizationId: string,
    membershipIds: string[],
  ): Promise<Project[]>;

  /**
   * Writes the members of the project: inserts the new ones, updates the changed ones and
   * deletes the removed ones.
   * @throws AlreadyProjectMemberError when another request already stored the same membership
   */
  abstract save(project: Project): Promise<void>;
}
