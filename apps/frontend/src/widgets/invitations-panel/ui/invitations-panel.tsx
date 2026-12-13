import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { sentInvitationsQuery } from '@/entities/invitation';
import { useCurrentOrganization } from '@/entities/organization';
import { useCurrentUser } from '@/entities/session';
import { InviteMembersForm } from '@/features/invite-members';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';
import { SentInvitations } from './sent-invitations';
import { UnverifiedEmailNotice } from './unverified-email-notice';

function InvitationsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-2">
      {[0, 1, 2].map((row) => (
        <Skeleton key={row} className="h-12 w-full" />
      ))}
    </div>
  );
}

/** The «Приглашения» section: the invite form (or a hint about the unverified email) and the sent invitations below. */
export function InvitationsPanel() {
  const { t } = useTranslation('invitations');
  const { organization } = useCurrentOrganization();
  const { data: user } = useCurrentUser();
  const sent = useQuery({
    ...sentInvitationsQuery(organization?.id ?? ''),
    enabled: !!organization,
  });

  if (!organization || !user) return <InvitationsSkeleton />;

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardContent>
          {user.emailVerified ? (
            <InviteMembersForm
              organizationId={organization.id}
              onInvited={(created) => toast.success(t('sent', { count: created.length }))}
            />
          ) : (
            <UnverifiedEmailNotice
              email={user.email}
              callbackPath={`/o/${organization.slug}/settings/invitations`}
            />
          )}
        </CardContent>
      </Card>
      <section aria-labelledby="sent-invitations-heading" className="flex flex-col gap-3">
        <h3 id="sent-invitations-heading" className="font-medium">
          {t('sentTitle')}
        </h3>
        {sent.isPending ? (
          <InvitationsSkeleton />
        ) : sent.isError ? (
          <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border p-6">
            <p>{t('loadFailed')}</p>
            <Button type="button" variant="outline" onClick={() => void sent.refetch()}>
              {t('retry')}
            </Button>
          </div>
        ) : sent.data.length === 0 ? (
          <p className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
            {t('empty')}
          </p>
        ) : (
          <SentInvitations organizationId={organization.id} invitations={sent.data} />
        )}
      </section>
    </div>
  );
}
