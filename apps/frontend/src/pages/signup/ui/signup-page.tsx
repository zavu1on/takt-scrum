import { Link } from 'react-router';
import { OAuthErrorAlert } from '@/entities/session';
import { SignInWithGithubButton } from '@/features/sign-in-with-github';
import { SignUpForm } from '@/features/sign-up';

export function SignupPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Регистрация</h1>
      <SignUpForm />
      <OAuthErrorAlert />
      <SignInWithGithubButton mode="sign-up" />
      <p className="text-sm text-muted-foreground">
        Уже есть аккаунт?{' '}
        <Link to="/login" className="underline underline-offset-4">
          Войти
        </Link>
      </p>
    </>
  );
}
