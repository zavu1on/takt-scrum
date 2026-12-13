import { type InvitationMail, InvitationMailer } from '../application/ports/invitation-mailer.js';

/** Fake mailer: keeps the mails in memory so tests can read them. */
export class RecordingInvitationMailer extends InvitationMailer {
  readonly mails: InvitationMail[] = [];

  send(mail: InvitationMail): Promise<void> {
    this.mails.push(mail);
    return Promise.resolve();
  }
}
