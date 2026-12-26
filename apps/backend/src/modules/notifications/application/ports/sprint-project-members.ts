import type { SprintMember } from '../../domain/sprint-arrhythmia.js';

/** The people of the project of a sprint. */
export abstract class SprintProjectMembers {
  /**
   * Call it inside a `UnitOfWork`: the members cannot be removed until its end.
   * @returns the explicit members of the project with an active membership
   */
  abstract listForShare(organizationId: string, projectId: string): Promise<SprintMember[]>;
}
