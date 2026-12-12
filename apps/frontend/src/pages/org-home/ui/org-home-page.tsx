import { useQuery } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { membersQuery } from '@/entities/member';
import { canManage, OrganizationLogo, useCurrentOrganization } from '@/entities/organization';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';

/** The home of an organization: its name and, for a lone manager, a hint to invite colleagues. */
export function OrgHomePage() {
  const { t } = useTranslation('organizations');
  const { organization } = useCurrentOrganization();
  const { data: members } = useQuery({
    ...membersQuery(organization?.id ?? ''),
    enabled: Boolean(organization),
  });

  if (!organization) {
    return (
      <section
        aria-busy="true"
        className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 md:px-6"
      >
        <Skeleton className="h-10 w-2/3 max-w-md" />
      </section>
    );
  }

  const showInvite = canManage(organization.role) && members?.length === 1;

  return (
    <section className="mx-auto flex w-full max-w-5xl animate-in flex-col gap-6 px-4 py-8 fade-in duration-(--duration-micro) md:px-6">
      <div className="flex items-center gap-3">
        <OrganizationLogo organization={organization} decorative className="size-10" />
        <h1 className="min-w-0 truncate font-display text-2xl leading-tight font-bold md:text-[2rem] md:leading-10">
          {organization.name}
        </h1>
      </div>
      {showInvite && (
        <Card>
          <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <p className="min-w-0 flex-1 text-muted-foreground">{t('home.inviteHint')}</p>
            <Button asChild className="w-full sm:w-auto">
              <Link to={`/o/${organization.slug}/settings/invitations`}>
                <UserPlus data-icon="inline-start" />
                {t('home.inviteAction')}
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
