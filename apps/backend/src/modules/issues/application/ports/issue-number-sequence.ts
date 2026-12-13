/** Hands out issue numbers of a project. A number is never given twice. */
export abstract class IssueNumberSequence {
  /** @returns the number after the last one given in the project, starting at 1 */
  abstract next(organizationId: string, projectId: string): Promise<number>;
}
