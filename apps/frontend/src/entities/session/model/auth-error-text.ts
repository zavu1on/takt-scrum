const AUTH_ERROR_TEXTS: Record<string, string> = {
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'Пользователь с таким email уже зарегистрирован',
  INVALID_EMAIL_OR_PASSWORD: 'Неверный email или пароль',
  TOO_MANY_ATTEMPTS: 'Слишком много попыток входа. Попробуйте позже',
  INVALID_TOKEN: 'Ссылка недействительна или устарела',
  INVALID_PASSWORD: 'Неверный текущий пароль',
  EMAIL_ALREADY_VERIFIED: 'Email уже подтверждён',
  CREDENTIAL_ACCOUNT_NOT_FOUND: 'У аккаунта нет пароля. Задайте его через восстановление пароля',
};

const FALLBACK_TEXT = 'Не удалось выполнить запрос. Попробуйте ещё раз';

/** Turns a Better Auth error code into a Russian text for the user. */
export function authErrorText(code: string | undefined): string {
  return (code && AUTH_ERROR_TEXTS[code]) || FALLBACK_TEXT;
}
