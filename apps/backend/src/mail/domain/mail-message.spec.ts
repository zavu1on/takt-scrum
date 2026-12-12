import { describe, expect, it } from 'vitest';
import {
  ConfirmEmailChangeMessage,
  InvalidMailMessageError,
  InvitationMessage,
  MailLocales,
  MailMessage,
  MessageTypes,
  RenderedMail,
  ResetPasswordMessage,
  VerifyEmailMessage,
} from './mail-message.js';

const verifyEmail = () =>
  new VerifyEmailMessage('anna@example.com', 'https://takt.local/verify?token=abc');
const resetPassword = () =>
  new ResetPasswordMessage('anna@example.com', 'https://takt.local/reset/abc123');
const confirmEmailChange = () =>
  new ConfirmEmailChangeMessage(
    'old@example.com',
    'new@example.com',
    'https://takt.local/confirm?token=xyz',
  );

describe('Verification email', () => {
  it('has the subject "Подтвердите email в Takt"', () => {
    expect(verifyEmail().render().subject).toBe('Подтвердите email в Takt');
  });

  it('is addressed to the user', () => {
    expect(verifyEmail().render().to).toBe('anna@example.com');
  });

  it('contains the link and says it is valid for 24 hours in both versions', () => {
    const { text, html } = verifyEmail().render();

    expect(text).toContain('https://takt.local/verify?token=abc');
    expect(text).toContain('24 часа');
    expect(html).toContain('href="https://takt.local/verify?token=abc"');
    expect(html).toContain('24 часа');
  });

  it('is written in Russian in both versions', () => {
    const { text, html } = verifyEmail().render();

    expect(text).toMatch(/[а-яА-Я]{4,}/);
    expect(html).toMatch(/[а-яА-Я]{4,}/);
  });
});

describe('Password reset email', () => {
  it('has the subject "Восстановление пароля в Takt"', () => {
    expect(resetPassword().render().subject).toBe('Восстановление пароля в Takt');
  });

  it('contains the /reset/<token> link in both versions', () => {
    const { text, html } = resetPassword().render();

    expect(text).toContain('https://takt.local/reset/abc123');
    expect(html).toContain('href="https://takt.local/reset/abc123"');
  });

  it('says the link is valid for 1 hour and works only once', () => {
    const { text, html } = resetPassword().render();

    for (const body of [text, html]) {
      expect(body).toContain('1 час');
      expect(body).toContain('один раз');
    }
  });
});

describe('Email change confirmation email', () => {
  it('has the subject "Подтвердите смену email в Takt"', () => {
    expect(confirmEmailChange().render().subject).toBe('Подтвердите смену email в Takt');
  });

  it('is sent to the old address', () => {
    expect(confirmEmailChange().render().to).toBe('old@example.com');
  });

  it('names the new address and contains the confirmation link', () => {
    const { text, html } = confirmEmailChange().render();

    expect(text).toContain('new@example.com');
    expect(text).toContain('https://takt.local/confirm?token=xyz');
    expect(html).toContain('new@example.com');
    expect(html).toContain('href="https://takt.local/confirm?token=xyz"');
  });
});

describe('Mail HTML escaping', () => {
  it('escapes the new address and the link in the HTML version', () => {
    const { html } = new ConfirmEmailChangeMessage(
      'old@example.com',
      '<script>alert(1)</script>@example.com',
      'https://takt.local/c?a=1&b="2"',
    ).render();

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('a=1&amp;b=&quot;2&quot;');
  });

  it('keeps the text version unescaped', () => {
    const { text } = new VerifyEmailMessage(
      'anna@example.com',
      'https://takt.local/c?a=1&b=2',
    ).render();

    expect(text).toContain('https://takt.local/c?a=1&b=2');
  });
});

describe('Rendered mail', () => {
  it('cannot be changed after creation', () => {
    const mail = verifyEmail().render();

    expect(mail).toBeInstanceOf(RenderedMail);
    expect(Object.isFrozen(mail)).toBe(true);
  });
});

describe('Mail message validation', () => {
  it.each([
    ['a verification email without an address', () => new VerifyEmailMessage('', 'https://x.test')],
    ['a verification email without a link', () => new VerifyEmailMessage('a@example.com', '')],
    ['a password reset email without a link', () => new ResetPasswordMessage('a@example.com', '')],
    [
      'an email change confirmation without the new address',
      () => new ConfirmEmailChangeMessage('a@example.com', '', 'https://x.test'),
    ],
  ])('rejects %s', (_name, create) => {
    expect(create).toThrow(InvalidMailMessageError);
  });
});

describe('Mail message payload', () => {
  it.each([
    ['verification email', verifyEmail, MessageTypes.VerifyEmail],
    ['password reset email', resetPassword, MessageTypes.ResetPassword],
    ['email change confirmation', confirmEmailChange, MessageTypes.ConfirmEmailChange],
  ])('restores a %s from its payload', (_name, create, type) => {
    const message = create();

    const restored = MailMessage.fromPayload(message.toPayload());

    expect(restored).toBeInstanceOf(message.constructor);
    expect(restored.type).toBe(type);
    expect(restored).toEqual(message);
    expect(restored.render()).toEqual(message.render());
  });

  it('keeps the type values of the job payload format', () => {
    expect(verifyEmail().toPayload()).toEqual({
      type: 'verify-email',
      to: 'anna@example.com',
      url: 'https://takt.local/verify?token=abc',
      locale: 'ru',
    });
    expect(confirmEmailChange().toPayload()).toEqual({
      type: 'confirm-email-change',
      to: 'old@example.com',
      newEmail: 'new@example.com',
      url: 'https://takt.local/confirm?token=xyz',
      locale: 'ru',
    });
  });

  it('writes the locale of the message to the payload and restores it', () => {
    const message = new VerifyEmailMessage('a@example.com', 'https://x.test', MailLocales.En);

    expect(message.toPayload().locale).toBe('en');
    expect(MailMessage.fromPayload(message.toPayload())).toEqual(message);
  });

  it('reads a job queued before the locale was added as Russian', () => {
    const restored = MailMessage.fromPayload({
      type: 'reset-password',
      to: 'a@example.com',
      url: 'https://x.test/reset/1',
    });

    expect(restored.locale).toBe(MailLocales.Ru);
    expect(restored.render().subject).toBe('Восстановление пароля в Takt');
  });

  it('rejects a job with a locale other than ru and en', () => {
    const payload = {
      type: 'verify-email',
      to: 'a@example.com',
      url: 'https://x.test',
      locale: 'de',
    };

    expect(() => MailMessage.fromPayload(payload)).toThrow(InvalidMailMessageError);
  });

  it.each([
    ['an unknown type', { type: 'newsletter', to: 'a@example.com', url: 'https://x.test' }],
    ['a missing url', { type: 'verify-email', to: 'a@example.com' }],
    ['a missing address', { type: 'reset-password', url: 'https://x.test' }],
    [
      'a missing new address',
      { type: 'confirm-email-change', to: 'a@example.com', url: 'https://x.test' },
    ],
    ['an extra field', { type: 'verify-email', to: 'a@example.com', url: 'https://x.test', x: 1 }],
    ['a field of a wrong type', { type: 'verify-email', to: 'a@example.com', url: 42 }],
    ['a payload that is not an object', 'verify-email'],
    ['a null payload', null],
  ])('rejects %s', (_name, payload) => {
    expect(() => MailMessage.fromPayload(payload)).toThrow(InvalidMailMessageError);
  });

  it('does not put the address or the link into the error', () => {
    const payload = { type: 'verify-email', to: 'secret@example.com', url: 42 };

    expect(() => MailMessage.fromPayload(payload)).toThrow(/^(?!.*secret@example\.com)/);
  });
});

describe('English mail', () => {
  const english = (create: (locale: MailLocales) => MailMessage) => create(MailLocales.En).render();

  it('has the English subject of the verification email', () => {
    const mail = english(
      (locale) => new VerifyEmailMessage('a@example.com', 'https://x.test/v', locale),
    );

    expect(mail.subject).toBe('Confirm your email in Takt');
    expect(mail.text).toContain('https://x.test/v');
    expect(mail.text).toContain('24 hours');
    expect(mail.html).toContain('24 hours');
    expect(mail.text).not.toMatch(/[а-яА-Я]/);
    expect(mail.html).not.toMatch(/[а-яА-Я]/);
  });

  it('has the English subject of the password reset email', () => {
    const mail = english(
      (locale) => new ResetPasswordMessage('a@example.com', 'https://x.test/reset/abc', locale),
    );

    expect(mail.subject).toBe('Reset your Takt password');
    expect(mail.text).toContain('https://x.test/reset/abc');
    expect(mail.text).toContain('1 hour');
    expect(mail.text).toContain('only once');
    expect(mail.text).not.toMatch(/[а-яА-Я]/);
  });

  it('has the English subject of the email change confirmation and names the new address', () => {
    const mail = english(
      (locale) =>
        new ConfirmEmailChangeMessage(
          'old@example.com',
          'new@example.com',
          'https://x.test/c',
          locale,
        ),
    );

    expect(mail.subject).toBe('Confirm your email change in Takt');
    expect(mail.text).toContain('new@example.com');
    expect(mail.text).toContain('https://x.test/c');
    expect(mail.html).toContain('href="https://x.test/c"');
    expect(mail.text).not.toMatch(/[а-яА-Я]/);
  });
});

describe('Invitation email', () => {
  const invitation = (inviterName = 'Анна', locale = MailLocales.Ru) =>
    new InvitationMessage(
      'vera@example.com',
      inviterName,
      'Acme',
      'https://takt.local/invite/tok123',
      locale,
    );

  it('has the subject "Анна приглашает вас в Acme в Takt"', () => {
    expect(invitation().render().subject).toBe('Анна приглашает вас в Acme в Takt');
  });

  it('names the organization and the inviter, contains the /invite/<token> link and says it is valid for 7 days', () => {
    const { text, html, to } = invitation().render();

    expect(to).toBe('vera@example.com');
    for (const body of [text, html]) {
      expect(body).toContain('Анна');
      expect(body).toContain('Acme');
      expect(body).toContain('https://takt.local/invite/tok123');
      expect(body).toContain('7 дней');
    }
    expect(html).toContain('href="https://takt.local/invite/tok123"');
  });

  it('has the English subject "Анна invited you to Acme on Takt" and an English text', () => {
    const mail = invitation('Анна', MailLocales.En).render();

    expect(mail.subject).toBe('Анна invited you to Acme on Takt');
    const body = invitation('Anna', MailLocales.En).render();
    expect(body.text).toContain('7 days');
    expect(body.text).not.toMatch(/[а-яА-Я]/);
    expect(body.html).not.toMatch(/[а-яА-Я]/);
  });

  it('escapes the names in the HTML version', () => {
    const { html } = invitation('<b>Anna</b>').render();

    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;b&gt;');
  });

  it('is restored from its payload with the locale', () => {
    const message = invitation('Анна', MailLocales.En);

    expect(message.toPayload()).toEqual({
      type: 'invitation',
      to: 'vera@example.com',
      url: 'https://takt.local/invite/tok123',
      inviterName: 'Анна',
      organizationName: 'Acme',
      locale: 'en',
    });
    expect(MailMessage.fromPayload(message.toPayload())).toEqual(message);
  });

  it.each([
    ['a missing inviter name', { organizationName: 'Acme' }],
    ['a missing organization name', { inviterName: 'Анна' }],
    ['an unknown locale', { inviterName: 'Анна', organizationName: 'Acme', locale: 'de' }],
  ])('rejects a job with %s', (_name, extra) => {
    const payload = { type: 'invitation', to: 'a@example.com', url: 'https://x.test', ...extra };

    expect(() => MailMessage.fromPayload(payload)).toThrow(InvalidMailMessageError);
  });

  it('does not accept the new address field of another mail type', () => {
    const payload = {
      type: 'invitation',
      to: 'a@example.com',
      url: 'https://x.test',
      inviterName: 'Анна',
      organizationName: 'Acme',
      newEmail: 'b@example.com',
    };

    expect(() => MailMessage.fromPayload(payload)).toThrow(InvalidMailMessageError);
  });
});
