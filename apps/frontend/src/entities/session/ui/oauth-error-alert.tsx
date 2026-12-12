import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { FieldError } from '@/shared/ui/field';
import { oauthErrorText } from '../model/oauth-error-text';

/** Shows the text for the OAuth `error` query parameter. It renders nothing without the parameter. */
export function OAuthErrorAlert() {
  const { t } = useTranslation(['errors']);
  const [searchParams] = useSearchParams();
  const code = searchParams.get('error');
  if (!code) return null;
  return <FieldError role="alert">{t(oauthErrorText(code))}</FieldError>;
}
