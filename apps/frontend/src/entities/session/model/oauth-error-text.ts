const NOT_VERIFIED_EMAIL =
  'GitHub не передал подтверждённый email. Подтвердите email на GitHub и попробуйте снова';
const ALREADY_LINKED = 'Этот аккаунт GitHub уже привязан к другому пользователю';

const OAUTH_ERROR_TEXTS: Record<string, string> = {
  account_not_linked:
    'Аккаунт с этим email уже есть. Войдите по email и паролю, а затем привяжите GitHub на странице онбординга',
  signup_disabled:
    'Этот аккаунт GitHub не привязан к Takt. Зарегистрируйтесь через GitHub на странице регистрации',
  email_not_found: NOT_VERIFIED_EMAIL,
  email_not_verified: NOT_VERIFIED_EMAIL,
  account_already_linked_to_different_user: ALREADY_LINKED,
};

const FALLBACK_TEXT = 'Не удалось войти через GitHub. Попробуйте ещё раз';

/** Turns an OAuth error code from the `error` query parameter into a Russian text. */
export function oauthErrorText(code: string | null | undefined): string {
  return (code && OAUTH_ERROR_TEXTS[code]) || FALLBACK_TEXT;
}
