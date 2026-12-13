import { useTranslation } from 'react-i18next';
import { retryAfterSeconds } from '@/shared/api/auth-client';
import { authErrorText, TOO_MANY_ATTEMPTS_KEY } from './auth-error-text';

interface AuthFailure {
  code?: string;
}

/** Returns a function that turns an error of `authClient` into a text in the interface language. */
export function useAuthErrorText() {
  const { t } = useTranslation(['errors']);
  return (error: AuthFailure): string => {
    const seconds = retryAfterSeconds(error);
    if (error.code === 'TOO_MANY_ATTEMPTS' && seconds !== undefined) {
      return t(TOO_MANY_ATTEMPTS_KEY, { count: Math.max(1, Math.ceil(seconds / 60)) });
    }
    return t(authErrorText(error.code));
  };
}
