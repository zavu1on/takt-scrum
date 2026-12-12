import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { invitationPreviewQuery } from '@/entities/invitation';
import { OAuthErrorAlert } from '@/entities/session';
import { useAcceptInvitationByToken } from '@/features/respond-to-invitation';
import { SignInWithGithubButton } from '@/features/sign-in-with-github';
import { SignUpForm } from '@/features/sign-up';
import { Skeleton } from '@/shared/ui/skeleton';

/** Sign-up of a person who followed an invitation link: the invited email is fixed. */
function InvitedSignUpForm({ token }: { token: string }) {
  const navigate = useNavigate();
  const accept = useAcceptInvitationByToken();
  const { data: preview, isPending } = useQuery(invitationPreviewQuery(token));

  if (isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
      </div>
    );
  }
  // An invalid or finished invitation is explained on its own page.
  if (!preview || preview.status !== 'pending') {
    return <Navigate to={`/invite/${encodeURIComponent(token)}`} replace />;
  }

  async function joinOrganization() {
    try {
      const joined = await accept.mutateAsync(token);
      await navigate(`/o/${joined.slug}`);
    } catch {
      await navigate(`/invite/${encodeURIComponent(token)}`);
    }
  }

  return <SignUpForm lockedEmail={preview.email} onSignedUp={joinOrganization} />;
}

export function SignupPage() {
  const { t } = useTranslation('auth');
  const [searchParams] = useSearchParams();
  const invite = searchParams.get('invite');
  const returnTo = invite ? `/invite/${encodeURIComponent(invite)}` : undefined;

  return (
    <>
      <h1 className="font-display text-xl font-semibold">{t('signUp.title')}</h1>
      {invite ? <InvitedSignUpForm token={invite} /> : <SignUpForm />}
      <OAuthErrorAlert />
      <SignInWithGithubButton mode="sign-up" callbackURL={returnTo} />
      <p className="text-sm text-muted-foreground">
        {t('signUp.haveAccount')}{' '}
        <Link
          to={returnTo ? `/login?redirectTo=${encodeURIComponent(returnTo)}` : '/login'}
          viewTransition
          className="underline underline-offset-4"
        >
          {t('signUp.signInLink')}
        </Link>
      </p>
    </>
  );
}
