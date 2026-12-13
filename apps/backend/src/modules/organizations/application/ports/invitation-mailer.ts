/** What the invitation mail needs. */
export interface InvitationMail {
  to: string;
  inviterName: string;
  organizationName: string;
  /** The link with the secret token. */
  url: string;
  /** Language of the recipient or, for an unknown recipient, of the inviter. */
  locale: string;
}

/** Sends the invitation mail. */
export abstract class InvitationMailer {
  /**
   * Puts the mail into the mail queue. It never throws: the invitation is stored already,
   * so a failure is logged and an Admin sends the mail again or copies the link.
   */
  abstract send(mail: InvitationMail): Promise<void>;
}
