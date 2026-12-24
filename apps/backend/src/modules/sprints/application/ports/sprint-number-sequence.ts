/** Hands out sprint numbers of a project. A number is never given twice. */
export abstract class SprintNumberSequence {
  /** Takes the next number and holds the counter lock until the transaction ends. */
  abstract next(organizationId: string, projectId: string): Promise<number>;

  /** @returns the number the next sprint would get, without taking it */
  abstract peek(projectId: string): Promise<number>;
}
