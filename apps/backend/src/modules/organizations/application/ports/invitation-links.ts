/** Builds the link of an invitation for the person who is invited. */
export abstract class InvitationLinks {
  /** @returns the absolute `/invite/{token}` URL */
  abstract linkFor(token: string): string;
}
