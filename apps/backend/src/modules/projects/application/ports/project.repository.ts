import type { Project } from '../../domain/project.js';

/** Storage of `Project` aggregates with their members. */
export abstract class ProjectRepository {
  /** @returns the project of the organization with the key, archived or not, or `null` */
  abstract findByKey(organizationId: string, key: string): Promise<Project | null>;

  /** @returns all keys of the organization that start with the prefix, including archived projects */
  abstract takenKeysStartingWith(organizationId: string, prefix: string): Promise<string[]>;

  /**
   * Inserts a new project with its members.
   * @throws ProjectKeyTakenError when another project of the organization has the key
   */
  abstract add(project: Project): Promise<void>;
}
