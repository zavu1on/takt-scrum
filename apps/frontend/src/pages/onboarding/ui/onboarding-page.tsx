import { useCurrentUser } from '@/entities/session';
import { EmailVerification } from '@/features/email-verification';
import { SignOutButton } from '@/features/sign-out';
import { SecuritySettings } from '@/widgets/security-settings';

export function OnboardingPage() {
  const { data: user } = useCurrentUser();

  return (
    <section className="flex flex-col items-start gap-4">
      <h1 className="text-xl font-semibold">Онбординг</h1>
      {user && <p>Вы вошли как {user.name}</p>}
      <EmailVerification />
      <SecuritySettings />
      <SignOutButton />
    </section>
  );
}
