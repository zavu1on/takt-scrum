import { InvalidInviteeEmailsError } from './organizations.errors.js';

const MAX_INVITEES = 20;

/** The addresses of one invite request: 1 to 20 different lowercase emails. */
export class InviteeEmails {
  private constructor(readonly values: readonly string[]) {
    Object.freeze(this);
  }

  /**
   * Lowercases the addresses and removes repeats. Email format is checked by the request schema.
   * @throws InvalidInviteeEmailsError when no address is left or more than 20 are left
   */
  static create(emails: readonly string[]): InviteeEmails {
    const values = [...new Set(emails.map((email) => email.trim().toLowerCase()))];
    if (values.length === 0 || values.length > MAX_INVITEES) {
      throw new InvalidInviteeEmailsError(`Invite 1 to ${MAX_INVITEES} different addresses`);
    }
    return new InviteeEmails(values);
  }
}
