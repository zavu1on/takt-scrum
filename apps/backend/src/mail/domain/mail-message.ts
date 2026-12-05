import { DomainError } from '../../shared/domain/domain-error.js';

/** Types of mail. The values are part of the job payload format, so they must not change. */
export enum MessageTypes {
  VerifyEmail = 'verify-email',
  ResetPassword = 'reset-password',
  ConfirmEmailChange = 'confirm-email-change',
}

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

interface Content {
  readonly subject: string;
  readonly paragraphs: readonly string[];
  readonly action: string;
  readonly footer: string;
}

/** A mail to send. It holds the data only and builds its own text in `render()`. */
export abstract class MailMessage {
  abstract readonly type: MessageTypes;

  protected constructor(
    readonly to: string,
    readonly url: string,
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
    return { type: this.type, to: this.to, url: this.url };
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
    const strict = (allowed: string[]) => {
      if (Object.keys(fields).some((key) => !allowed.includes(key))) {
        throw new InvalidMailMessageError('Mail payload has an unknown field');
      }
    };
    switch (fields.type) {
      case MessageTypes.VerifyEmail:
        strict(['type', 'to', 'url']);
        return new VerifyEmailMessage(requireText('to', fields.to), requireText('url', fields.url));
      case MessageTypes.ResetPassword:
        strict(['type', 'to', 'url']);
        return new ResetPasswordMessage(
          requireText('to', fields.to),
          requireText('url', fields.url),
        );
      case MessageTypes.ConfirmEmailChange:
        strict(['type', 'to', 'url', 'newEmail']);
        return new ConfirmEmailChangeMessage(
          requireText('to', fields.to),
          requireText('newEmail', fields.newEmail),
          requireText('url', fields.url),
        );
      default:
        throw new InvalidMailMessageError('Mail payload has an unknown type');
    }
  }

  protected build({ subject, paragraphs, action, footer }: Content): RenderedMail {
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

  constructor(to: string, url: string) {
    super(to, url);
  }

  render(): RenderedMail {
    return this.build({
      subject: 'Подтвердите email в Takt',
      paragraphs: ['Добро пожаловать в Takt! Подтвердите свой email, чтобы начать работу.'],
      action: 'Подтвердить email',
      footer:
        'Ссылка действует 24 часа. Если вы не регистрировались в Takt, просто проигнорируйте это письмо.',
    });
  }
}

/** Email with a one-time link to set a new password. */
export class ResetPasswordMessage extends MailMessage {
  readonly type = MessageTypes.ResetPassword;

  constructor(to: string, url: string) {
    super(to, url);
  }

  render(): RenderedMail {
    return this.build({
      subject: 'Восстановление пароля в Takt',
      paragraphs: ['Мы получили запрос на восстановление пароля в Takt.'],
      action: 'Задать новый пароль',
      footer:
        'Ссылка действует 1 час и срабатывает один раз. Если вы не запрашивали восстановление, просто проигнорируйте это письмо.',
    });
  }
}

/** Email to the old address that asks to confirm a change to `newEmail`. */
export class ConfirmEmailChangeMessage extends MailMessage {
  readonly type = MessageTypes.ConfirmEmailChange;

  constructor(
    to: string,
    readonly newEmail: string,
    url: string,
  ) {
    super(to, url);
    requireText('newEmail', newEmail);
  }

  override toPayload(): Record<string, string> {
    return { ...super.toPayload(), newEmail: this.newEmail };
  }

  render(): RenderedMail {
    return this.build({
      subject: 'Подтвердите смену email в Takt',
      paragraphs: [
        `Вы запросили смену email в Takt. Новый адрес: ${this.newEmail}.`,
        'Подтвердите смену по ссылке ниже.',
      ],
      action: 'Подтвердить смену email',
      footer: 'Если вы не запрашивали смену email, просто проигнорируйте это письмо.',
    });
  }
}
