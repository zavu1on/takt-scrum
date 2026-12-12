import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ForgotPasswordForm } from '@/features/forgot-password';

export function ForgotPage() {
  const { t } = useTranslation('auth');
  return (
    <>
      <h1 className="font-display text-xl font-semibold">{t('forgot.title')}</h1>
      <p className="text-sm text-muted-foreground">{t('forgot.description')}</p>
      <ForgotPasswordForm />
      <p className="text-sm text-muted-foreground">
        <Link to="/login" viewTransition className="underline underline-offset-4">
          {t('forgot.back')}
        </Link>
      </p>
    </>
  );
}
