import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { OAuthErrorAlert } from '@/entities/session';
import { SignInWithGithubButton } from '@/features/sign-in-with-github';
import { SignUpForm } from '@/features/sign-up';

export function SignupPage() {
  const { t } = useTranslation('auth');
  return (
    <>
      <h1 className="font-display text-xl font-semibold">{t('signUp.title')}</h1>
      <SignUpForm />
      <OAuthErrorAlert />
      <SignInWithGithubButton mode="sign-up" />
      <p className="text-sm text-muted-foreground">
        {t('signUp.haveAccount')}{' '}
        <Link to="/login" viewTransition className="underline underline-offset-4">
          {t('signUp.signInLink')}
        </Link>
      </p>
    </>
  );
}
