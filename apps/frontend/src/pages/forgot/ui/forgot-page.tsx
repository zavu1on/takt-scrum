import { Link } from 'react-router';
import { ForgotPasswordForm } from '@/features/forgot-password';

export function ForgotPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Восстановление пароля</h1>
      <p className="text-sm text-muted-foreground">
        Укажите email аккаунта, и мы отправим ссылку для создания нового пароля.
      </p>
      <ForgotPasswordForm />
      <p className="text-sm text-muted-foreground">
        <Link to="/login" className="underline underline-offset-4">
          Вернуться ко входу
        </Link>
      </p>
    </>
  );
}
