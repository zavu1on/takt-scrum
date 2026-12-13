import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { ResetPasswordForm } from '@/features/reset-password';

export function ResetPage() {
  const { t } = useTranslation('auth');
  const { token = '' } = useParams();

  return (
    <>
      <h1 className="font-display text-xl font-semibold">{t('reset.title')}</h1>
      <ResetPasswordForm token={token} />
    </>
  );
}
