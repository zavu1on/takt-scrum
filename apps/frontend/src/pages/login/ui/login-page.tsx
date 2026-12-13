import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { OAuthErrorAlert } from '@/entities/session';
import { SignInForm } from '@/features/sign-in';
import { SignInWithGithubButton } from '@/features/sign-in-with-github';
import { Alert, AlertDescription } from '@/shared/ui/alert';

export function LoginPage() {
  const { t } = useTranslation('auth');
  const [searchParams] = useSearchParams();
  const notices: string[] = [];
  if (searchParams.get('accountDeleted') === '1') notices.push(t('signIn.accountDeleted'));
  if (searchParams.get('passwordReset') === '1') notices.push(t('signIn.passwordResetDone'));

  return (
    <>
      <h1 className="font-display text-xl font-semibold">{t('signIn.title')}</h1>
      {notices.map((notice) => (
        <Alert key={notice} role="status" className="animate-in fade-in">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ))}
      <SignInForm />
      <p className="text-sm text-muted-foreground">
        <Link to="/forgot" className="underline underline-offset-4">
          {t('signIn.forgotLink')}
        </Link>
      </p>
      <OAuthErrorAlert />
      <SignInWithGithubButton mode="sign-in" />
      <p className="text-sm text-muted-foreground">
        {t('signIn.noAccount')}{' '}
        <Link to="/signup" viewTransition className="underline underline-offset-4">
          {t('signIn.createAccount')}
        </Link>
      </p>
    </>
  );
}
