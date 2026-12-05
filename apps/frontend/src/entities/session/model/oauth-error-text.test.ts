import { OAUTH_ERROR_CODES } from '@takt/contracts';
import { authErrorText } from './auth-error-text';
import { oauthErrorText } from './oauth-error-text';

const GENERAL = 'Не удалось войти через GitHub. Попробуйте ещё раз';

describe('oauthErrorText', () => {
  it.each([
    [
      'account_not_linked',
      'Аккаунт с этим email уже есть. Войдите по email и паролю, а затем привяжите GitHub на странице онбординга',
    ],
    [
      'signup_disabled',
      'Этот аккаунт GitHub не привязан к Takt. Зарегистрируйтесь через GitHub на странице регистрации',
    ],
    [
      'email_not_found',
      'GitHub не передал подтверждённый email. Подтвердите email на GitHub и попробуйте снова',
    ],
    [
      'email_not_verified',
      'GitHub не передал подтверждённый email. Подтвердите email на GitHub и попробуйте снова',
    ],
    [
      'account_already_linked_to_different_user',
      'Этот аккаунт GitHub уже привязан к другому пользователю',
    ],
  ])('returns the text for %s', (code, text) => {
    expect(oauthErrorText(code)).toBe(text);
  });

  it('covers every OAuth error code except unable_to_link_account with a specific text', () => {
    for (const code of OAUTH_ERROR_CODES.filter((c) => c !== 'unable_to_link_account'))
      expect(oauthErrorText(code)).not.toBe(GENERAL);
  });

  it.each(['unable_to_link_account', 'something_else', '', undefined])(
    'returns the general text for %s',
    (code) => {
      expect(oauthErrorText(code)).toBe(GENERAL);
    },
  );
});

describe('authErrorText for the new codes', () => {
  it.each([
    ['INVALID_TOKEN', 'Ссылка недействительна или устарела'],
    ['INVALID_PASSWORD', 'Неверный текущий пароль'],
    ['EMAIL_ALREADY_VERIFIED', 'Email уже подтверждён'],
    [
      'CREDENTIAL_ACCOUNT_NOT_FOUND',
      'У аккаунта нет пароля. Задайте его через восстановление пароля',
    ],
  ])('returns the text for %s', (code, text) => {
    expect(authErrorText(code)).toBe(text);
  });
});
