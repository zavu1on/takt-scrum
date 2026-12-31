/** The role of the creator in the organization. */
export type ExampleCreatorRole = 'owner' | 'admin' | 'member';

export interface NewExampleProject {
  organizationId: string;
  /** The active membership of the creator. */
  membershipId: string;
  organizationRole: ExampleCreatorRole;
  /** The key that the example wants; the project gets another one when it is taken. */
  key: string;
  name: string;
  description: string;
}

/** Creates the project of the example. Owned by the projects context. */
export abstract class ExampleProjects {
  /**
   * Creates the project with the creator as its Lead and the default sprint length.
   * The rules of the projects context apply, so its errors come out of this method.
   */
  abstract create(project: NewExampleProject): Promise<{ id: string; key: string }>;
}
