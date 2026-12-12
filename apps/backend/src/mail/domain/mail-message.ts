import { DomainError } from '../../shared/domain/domain-error.js';
import { MailLocales, MessageTypes } from './mail-enums.js';
import { MAIL_TEXTS, type MailTextParams } from './mail-texts.js';

export { MailLocales, MessageTypes };

/** A mail has an unknown type or invalid fields. The message never contains the address or the link. */
export class InvalidMailMessageError extends DomainError {}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] as string);
}

function requireText(field: string, value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new InvalidMailMessageError(`Mail field "${field}" must be a non-empty string`);
  }
  return value;
}

/** Reads the language of a payload. A job without a language was queued before it existed, so it is Russian. */
function parseLocale(value: unknown): MailLocales {
  if (value === undefined) return MailLocales.Ru;
  if (value === MailLocales.Ru || value === MailLocales.En) return value;
  throw new InvalidMailMessageError('Mail payload has an unknown locale');
}

/** A finished mail, ready for a transport. */
export class RenderedMail {
  constructor(
    readonly to: string,
    readonly subject: string,
    readonly text: string,
    readonly html: string,
  ) {
    Object.freeze(this);
  }
}

/** A mail to send. It holds the data only and builds its own text in `render()`. */
export abstract class MailMessage {
  abstract readonly type: MessageTypes;

  protected constructor(
    readonly to: string,
    readonly url: string,
    readonly locale: MailLocales,
  ) {
    requireText('to', to);
    requireText('url', url);
  }

  /**
   * Builds the subject, text and HTML. Pure: same message, same result.
   * Values are escaped in the HTML version only.
   */
  abstract render(): RenderedMail;

  /** Plain object for the queue. `fromPayload` reads it back. */
  toPayload(): Record<string, string> {
    return { type: this.type, to: this.to, url: this.url, locale: this.locale };
  }

  /**
   * Restores a message from a queue payload.
   * @throws {InvalidMailMessageError} when the type is unknown, a field is missing or invalid, or there is an extra field.
   */
  static fromPayload(payload: unknown): MailMessage {
    if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
      throw new InvalidMailMessageError('Mail payload must be an object');
    }
    const fields = payload as Record<string, unknown>;
    const locale = parseLocale(fields.locale);
    const strict = (allowed: string[]) => {
      if (Object.keys(fields).some((key) => !allowed.includes(key))) {
        throw new InvalidMailMessageError('Mail payload has an unknown field');
      }
    };
    switch (fields.type) {
      case MessageTypes.VerifyEmail:
        strict(['type', 'to', 'url', 'locale']);
        return new VerifyEmailMessage(
          requireText('to', fields.to),
          requireText('url', fields.url),
          locale,
        );
      case MessageTypes.ResetPassword:
        strict(['type', 'to', 'url', 'locale']);
        return new ResetPasswordMessage(
          requireText('to', fields.to),
          requireText('url', fields.url),
          locale,
        );
      case MessageTypes.ConfirmEmailChange:
        strict(['type', 'to', 'url', 'newEmail', 'locale']);
        return new ConfirmEmailChangeMessage(
          requireText('to', fields.to),
          requireText('newEmail', fields.newEmail),
          requireText('url', fields.url),
          locale,
        );
      case MessageTypes.Invitation:
        strict(['type', 'to', 'url', 'inviterName', 'organizationName', 'locale']);
        return new InvitationMessage(
          requireText('to', fields.to),
          requireText('inviterName', fields.inviterName),
          requireText('organizationName', fields.organizationName),
          requireText('url', fields.url),
          locale,
        );
      default:
        throw new InvalidMailMessageError('Mail payload has an unknown type');
    }
  }

  /** Builds the mail from the text of the message type in the message language. */
  protected build(params: MailTextParams = {}): RenderedMail {
    const { subject, paragraphs, action, footer } = MAIL_TEXTS[this.locale][this.type](params);
    const text = [...paragraphs, `${action}: ${this.url}`, footer].join('\n\n');
    const html = [
      ...paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`),
      `<p><a href="${escapeHtml(this.url)}">${escapeHtml(action)}</a></p>`,
      `<p>${escapeHtml(footer)}</p>`,
    ].join('\n');
    return new RenderedMail(this.to, subject, text, html);
  }
}

/** Email that asks a new user to confirm the address. */
export class VerifyEmailMessage extends MailMessage {
  readonly type = MessageTypes.VerifyEmail;

  constructor(to: string, url: string, locale: MailLocales = MailLocales.Ru) {
    super(to, url, locale);
  }

  render(): RenderedMail {
    return this.build();
  }
}

/** Email with a one-time link to set a new password. */
export class ResetPasswordMessage extends MailMessage {
  readonly type = MessageTypes.ResetPassword;

  constructor(to: string, url: string, locale: MailLocales = MailLocales.Ru) {
    super(to, url, locale);
  }

  render(): RenderedMail {
    return this.build();
  }
}

/** Email to the old address that asks to confirm a change to `newEmail`. */
export class ConfirmEmailChangeMessage extends MailMessage {
  readonly type = MessageTypes.ConfirmEmailChange;

  constructor(
    to: string,
    readonly newEmail: string,
    url: string,
    locale: MailLocales = MailLocales.Ru,
  ) {
    super(to, url, locale);
    requireText('newEmail', newEmail);
  }

  override toPayload(): Record<string, string> {
    return { ...super.toPayload(), newEmail: this.newEmail };
  }

  render(): RenderedMail {
    return this.build({ newEmail: this.newEmail });
  }
}

/** Email that invites the recipient to an organization by a link with a secret token. */
export class InvitationMessage extends MailMessage {
  readonly type = MessageTypes.Invitation;

  constructor(
    to: string,
    readonly inviterName: string,
    readonly organizationName: string,
    url: string,
    locale: MailLocales = MailLocales.Ru,
  ) {
    super(to, url, locale);
    requireText('inviterName', inviterName);
    requireText('organizationName', organizationName);
  }

  override toPayload(): Record<string, string> {
    return {
      ...super.toPayload(),
      inviterName: this.inviterName,
      organizationName: this.organizationName,
    };
  }

  render(): RenderedMail {
    return this.build({
      inviterName: this.inviterName,
      organizationName: this.organizationName,
    });
  }
}
