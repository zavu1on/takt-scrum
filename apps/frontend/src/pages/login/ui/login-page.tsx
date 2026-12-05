import { Link } from 'react-router';
import { SignInForm } from '@/features/sign-in';

export function LoginPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Вход</h1>
      <SignInForm />
      <p className="text-sm text-muted-foreground">
        Нет аккаунта?{' '}
        <Link to="/signup" className="underline underline-offset-4">
          Создать аккаунт
        </Link>
      </p>
    </>
  );
}
