import type { InvitationPreviewResponse } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { invitationPreviewQuery } from '@/entities/invitation';
import { useCurrentUser } from '@/entities/session';
import {
  useAcceptInvitationByToken,
  useDeclineInvitationByToken,
} from '@/features/respond-to-invitation';
import { SwitchAccountButton } from '@/features/sign-out';
import { ApiRequestError } from '@/shared/api/http';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';

function Message({ text }: { text: string }) {
  const { t } = useTranslation('invitations');
  return (
    <>
      <h1 className="font-display text-xl font-semibold">{text}</h1>
      <p className="text-sm">
        <Link to="/" className="underline underline-offset-4">
          {t('page.home')}
        </Link>
      </p>
    </>
  );
}

function SignedInActions({ token }: { token: string }) {
  const { t } = useTranslation('invitations');
  const navigate = useNavigate();
  const accept = useAcceptInvitationByToken();
  const decline = useDeclineInvitationByToken();
  const busy = accept.isPending || decline.isPending;

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        disabled={busy}
        onClick={() =>
          accept.mutate(token, {
            onSuccess: (joined) => void navigate(`/o/${joined.slug}`),
            onError: () => toast.error(t('failed')),
          })
        }
      >
        {accept.isPending && <Loader2 className="animate-spin" />}
        {t('accept')}
      </Button>
      <Button
        variant="ghost"
        disabled={busy}
        onClick={() =>
          decline.mutate(token, {
            onSuccess: () => void navigate('/'),
            onError: () => toast.error(t('failed')),
          })
        }
      >
        {decline.isPending && <Loader2 className="animate-spin" />}
        {t('decline')}
      </Button>
    </div>
  );
}

function InviteDetails({
  token,
  preview,
  userEmail,
}: {
  token: string;
  preview: InvitationPreviewResponse;
  /** The email of the signed-in user, or `null` for a guest. */
  userEmail: string | null;
}) {
  const { t } = useTranslation('invitations');
  const { t: tOrganizations } = useTranslation('organizations');
  const returnTo = `/invite/${token}`;
  const matches = userEmail?.toLowerCase() === preview.email.toLowerCase();

  return (
    <>
      <h1 className="font-display text-xl font-semibold">
        {t('page.heading', { name: preview.invitedByName, organization: preview.organizationName })}
      </h1>
      <div className="flex flex-col gap-1 text-sm text-muted-foreground">
        <p>{t('page.role', { role: tOrganizations(`roles.${preview.role}`) })}</p>
        <p className="break-words">{t('page.addressedTo', { email: preview.email })}</p>
      </div>
      {userEmail === null ? (
        <div className="flex">
          {preview.accountExists ? (
            <Button asChild>
              <Link to={`/login?redirectTo=${encodeURIComponent(returnTo)}`}>
                {t('page.signIn')}
              </Link>
            </Button>
          ) : (
            <Button asChild>
              <Link to={`/signup?invite=${encodeURIComponent(token)}`}>{t('page.signUp')}</Link>
            </Button>
          )}
        </div>
      ) : matches ? (
        <SignedInActions token={token} />
      ) : (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="text-sm">
            {t('page.mismatch', { email: preview.email })}
          </p>
          <SwitchAccountButton returnTo={returnTo} />
        </div>
      )}
    </>
  );
}

/** The page of an invitation link: it works for a guest and for a signed-in user. */
export function InvitePage() {
  const { t } = useTranslation('invitations');
  const { token = '' } = useParams();
  const { data: user } = useCurrentUser();
  const { data: preview, error, isPending, refetch } = useQuery(invitationPreviewQuery(token));

  let content;
  if (isPending) {
    content = (
      <div aria-busy="true" className="flex flex-col gap-3">
        <Skeleton className="h-7 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-9 w-32" />
      </div>
    );
  } else if (error instanceof ApiRequestError && error.status === 404) {
    content = <Message text={t('page.invalid')} />;
  } else if (error || !preview) {
    content = (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>{t('page.loadFailed')}</p>
        <Button variant="outline" onClick={() => void refetch()}>
          {t('page.retry')}
        </Button>
      </div>
    );
  } else if (preview.status === 'expired') {
    content = <Message text={t('page.expired')} />;
  } else if (preview.status !== 'pending') {
    content = <Message text={t('page.invalid')} />;
  } else {
    content = <InviteDetails token={token} preview={preview} userEmail={user?.email ?? null} />;
  }

  // A guest sees the page inside the card of the guest layout, a user gets their own card.
  if (!user) return content;
  return (
    <div className="mx-auto w-full max-w-md px-4 py-8">
      <Card>
        <CardContent className="flex flex-col gap-4">{content}</CardContent>
      </Card>
    </div>
  );
}
