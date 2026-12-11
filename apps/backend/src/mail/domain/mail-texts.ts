import { MailLocales, MessageTypes } from './mail-enums.js';

/** Text parts of one mail. `build()` puts the link between the paragraphs and the footer. */
export interface MailText {
  readonly subject: string;
  readonly paragraphs: readonly string[];
  readonly action: string;
  readonly footer: string;
}

/** Texts of the mails by language and type. `newEmail` is used by the email change mail only. */
export const MAIL_TEXTS: Record<
  MailLocales,
  Record<MessageTypes, (newEmail: string) => MailText>
> = {
  [MailLocales.Ru]: {
    [MessageTypes.VerifyEmail]: () => ({
      subject: 'Подтвердите email в Takt',
      paragraphs: ['Добро пожаловать в Takt! Подтвердите свой email, чтобы начать работу.'],
      action: 'Подтвердить email',
      footer:
        'Ссылка действует 24 часа. Если вы не регистрировались в Takt, просто проигнорируйте это письмо.',
    }),
    [MessageTypes.ResetPassword]: () => ({
      subject: 'Восстановление пароля в Takt',
      paragraphs: ['Мы получили запрос на восстановление пароля в Takt.'],
      action: 'Задать новый пароль',
      footer:
        'Ссылка действует 1 час и срабатывает один раз. Если вы не запрашивали восстановление, просто проигнорируйте это письмо.',
    }),
    [MessageTypes.ConfirmEmailChange]: (newEmail) => ({
      subject: 'Подтвердите смену email в Takt',
      paragraphs: [
        `Вы запросили смену email в Takt. Новый адрес: ${newEmail}.`,
        'Подтвердите смену по ссылке ниже.',
      ],
      action: 'Подтвердить смену email',
      footer: 'Если вы не запрашивали смену email, просто проигнорируйте это письмо.',
    }),
  },
  [MailLocales.En]: {
    [MessageTypes.VerifyEmail]: () => ({
      subject: 'Confirm your email in Takt',
      paragraphs: ['Welcome to Takt! Confirm your email to get started.'],
      action: 'Confirm email',
      footer:
        'The link is valid for 24 hours. If you did not sign up for Takt, just ignore this email.',
    }),
    [MessageTypes.ResetPassword]: () => ({
      subject: 'Reset your Takt password',
      paragraphs: ['We received a request to reset your password in Takt.'],
      action: 'Set a new password',
      footer:
        'The link is valid for 1 hour and works only once. If you did not request a reset, just ignore this email.',
    }),
    [MessageTypes.ConfirmEmailChange]: (newEmail) => ({
      subject: 'Confirm your email change in Takt',
      paragraphs: [
        `You asked to change your email in Takt. The new address is ${newEmail}.`,
        'Confirm the change with the link below.',
      ],
      action: 'Confirm email change',
      footer: 'If you did not request an email change, just ignore this email.',
    }),
  },
};
