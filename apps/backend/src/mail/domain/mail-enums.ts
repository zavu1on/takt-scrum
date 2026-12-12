/** Types of mail. The values are part of the job payload format, so they must not change. */
export enum MessageTypes {
  VerifyEmail = 'verify-email',
  ResetPassword = 'reset-password',
  ConfirmEmailChange = 'confirm-email-change',
  Invitation = 'invitation',
}

/** Languages of the mails. The values are part of the job payload format. */
export enum MailLocales {
  Ru = 'ru',
  En = 'en',
}
