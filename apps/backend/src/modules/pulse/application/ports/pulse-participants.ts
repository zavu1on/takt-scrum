/** The member who reads the project. */
export interface PulseActor {
  organizationId: string;
  membershipId: string;
}

/** Members of the projects context. */
export abstract class PulseParticipants {
  /** @returns the users who are explicit members of the project with the `check_in` permission */
  abstract list(actor: PulseActor, projectKey: string): Promise<string[]>;
}
