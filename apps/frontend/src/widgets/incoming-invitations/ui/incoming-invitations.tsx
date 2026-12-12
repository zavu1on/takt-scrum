import type { IncomingInvitationsResponse } from '@takt/contracts';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useIncomingInvitations } from '@/entities/invitation';
import { OrganizationLogo } from '@/entities/organization';
import { useCurrentUser } from '@/entities/session';
import { useAcceptInvitation, useDeclineInvitation } from '@/features/respond-to-invitation';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';

function InvitationItem({ invitation }: { invitation: IncomingInvitationsResponse[number] }) {
  const { t } = useTranslation('invitations');
  const { t: tOrganizations } = useTranslation('organizations');
  const navigate = useNavigate();
  const accept = useAcceptInvitation();
  const decline = useDeclineInvitation();
  const busy = accept.isPending || decline.isPending;
  const { organization } = invitation;

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center">
      <OrganizationLogo organization={organization} decorative className="size-10" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{organization.name}</span>
        <span className="text-sm text-muted-foreground">
          {t('details', {
            role: tOrganizations(`roles.${invitation.role}`),
            name: invitation.invitedByName,
          })}
        </span>
      </div>
      <div className="flex gap-2">
        <Button
          disabled={busy}
          onClick={() =>
            accept.mutate(invitation.id, {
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
          onClick={() => decline.mutate(invitation.id, { onError: () => toast.error(t('failed')) })}
        >
          {decline.isPending && <Loader2 className="animate-spin" />}
          {t('decline')}
        </Button>
      </div>
    </li>
  );
}

function InvitationsBody() {
  const { t } = useTranslation('invitations');
  const { data: user } = useCurrentUser();
  const { data: invitations, isPending } = useIncomingInvitations();

  if (user && !user.emailVerified) {
    return <p className="text-muted-foreground">{t('incoming.unverified')}</p>;
  }
  if (isPending || !user) {
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        <Skeleton className="h-[74px] w-full rounded-xl" />
        <Skeleton className="h-[74px] w-full rounded-xl" />
      </div>
    );
  }
  if (!invitations || invitations.length === 0) {
    return <p className="text-muted-foreground">{t('incoming.empty', { email: user.email })}</p>;
  }
  return (
    <ul className="flex flex-col gap-3">
      {invitations.map((invitation) => (
        <InvitationItem key={invitation.id} invitation={invitation} />
      ))}
    </ul>
  );
}

/** The «Приглашения» block of the onboarding screen: incoming invitations with «Принять» and «Отклонить». */
export function IncomingInvitations() {
  const { t } = useTranslation('invitations');
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">{t('title')}</h2>
      <InvitationsBody />
    </section>
  );
}
