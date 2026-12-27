/** Members of the projects context. */
export abstract class PulseParticipants {
  /** @returns the users who are explicit members of the project with the `check_in` permission */
  abstract list(organizationId: string, projectKey: string): Promise<string[]>;
}
