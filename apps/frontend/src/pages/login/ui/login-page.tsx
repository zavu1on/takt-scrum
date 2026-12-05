import { Link, useSearchParams } from 'react-router';
import { OAuthErrorAlert } from '@/entities/session';
import { SignInForm } from '@/features/sign-in';
import { SignInWithGithubButton } from '@/features/sign-in-with-github';

export function LoginPage() {
  const [searchParams] = useSearchParams();
  const passwordReset = searchParams.get('passwordReset') === '1';

  return (
    <>
      <h1 className="text-xl font-semibold">Вход</h1>
      {passwordReset && (
        <p role="status" className="text-sm text-muted-foreground">
          Пароль изменён. Войдите с новым паролем
        </p>
      )}
      <SignInForm />
      <p className="text-sm text-muted-foreground">
        <Link to="/forgot" className="underline underline-offset-4">
          Забыли пароль?
        </Link>
      </p>
      <OAuthErrorAlert />
      <SignInWithGithubButton mode="sign-in" />
      <p className="text-sm text-muted-foreground">
        Нет аккаунта?{' '}
        <Link to="/signup" className="underline underline-offset-4">
          Создать аккаунт
        </Link>
      </p>
    </>
  );
}
