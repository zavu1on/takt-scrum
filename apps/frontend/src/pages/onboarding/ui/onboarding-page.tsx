import { useCurrentUser } from '@/entities/session';
import { SignOutButton } from '@/features/sign-out';

export function OnboardingPage() {
  const { data: user } = useCurrentUser();

  return (
    <section className="flex flex-col items-start gap-4">
      <h1 className="text-xl font-semibold">Онбординг</h1>
      {user && <p>Вы вошли как {user.name}</p>}
      <SignOutButton />
    </section>
  );
}
