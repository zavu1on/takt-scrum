import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate, useParams } from 'react-router';
import { useOrganizations } from '@/entities/organization';
import { useCurrentUser } from '@/entities/session';
import { InviteMembersForm } from '@/features/invite-members';
import { Button } from '@/shared/ui/button';
import { Card, CardContent, CardHeader } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';

/** Step 2 of the wizard: invite colleagues to the created organization or skip. Both ways lead to step 3. The address keeps the step after a reload. */
export function OnboardingColleaguesPage() {
  const { t } = useTranslation('organizations');
  const { t: tInvitations } = useTranslation('invitations');
  const { orgSlug } = useParams();
  const navigate = useNavigate();
  const { data: user } = useCurrentUser();
  const { data: organizations, isPending } = useOrganizations();
  const organization = organizations?.find((item) => item.slug === orgSlug);

  if (isPending || !user) {
    return (
      <div
        aria-busy="true"
        className="mx-auto flex w-full max-w-120 flex-col gap-4 px-4 py-8 md:px-6"
      >
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }
  if (!organization) return <Navigate to="/onboarding" replace />;

  const openFirstProject = () => void navigate(`/onboarding/new/${organization.slug}/project`);

  return (
    <div className="mx-auto flex w-full max-w-120 flex-col gap-4 px-4 py-8 md:px-6">
      <p className="text-sm font-medium text-muted-foreground">{t('colleagues.step')}</p>
      <Card>
        <CardHeader>
          <h1 className="font-heading text-base leading-snug font-medium">
            {t('colleagues.title')}
          </h1>
        </CardHeader>
        <CardContent>
          {user.emailVerified ? (
            <InviteMembersForm organizationId={organization.id} onInvited={openFirstProject}>
              <Button type="button" variant="ghost" onClick={openFirstProject}>
                {t('colleagues.skip')}
              </Button>
            </InviteMembersForm>
          ) : (
            <div className="flex flex-col gap-4">
              <p className="text-muted-foreground">{tInvitations('invite.unverified')}</p>
              <Button type="button" onClick={openFirstProject} className="self-end">
                {t('colleagues.continue')}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
