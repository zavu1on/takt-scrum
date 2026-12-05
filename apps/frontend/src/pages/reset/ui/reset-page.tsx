import { useParams } from 'react-router';
import { ResetPasswordForm } from '@/features/reset-password';

export function ResetPage() {
  const { token = '' } = useParams();

  return (
    <>
      <h1 className="text-xl font-semibold">Новый пароль</h1>
      <ResetPasswordForm token={token} />
    </>
  );
}
