import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { OrganizationLogo, useOrganizations } from '@/entities/organization';
import { useCurrentUser } from '@/entities/session';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';
import { IncomingInvitations } from '@/widgets/incoming-invitations';

/** The screen of a user without a current organization: create one, answer invitations or open an existing one. */
export function OnboardingPage() {
  const { t } = useTranslation();
  const { data: user, isPending } = useCurrentUser();
  const { data: organizations = [] } = useOrganizations();

  if (isPending || !user) {
    return (
      <section
        aria-busy="true"
        className="mx-auto flex w-full max-w-160 flex-col gap-6 px-4 py-8 md:px-6"
      >
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </section>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-160 animate-in flex-col gap-6 px-4 py-8 fade-in duration-(--duration-micro) md:px-6">
      <h1 className="font-display text-2xl leading-tight font-bold md:text-[2rem] md:leading-10">
        {t('onboarding.greeting', { name: user.name })}
      </h1>
      {organizations.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">{t('onboarding.organizations.title')}</h2>
          <ul className="flex flex-col gap-2">
            {organizations.map((organization) => (
              <li key={organization.id}>
                <Link
                  to={`/o/${organization.slug}`}
                  className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 text-foreground transition-colors duration-(--duration-micro) hover:bg-muted"
                >
                  <OrganizationLogo organization={organization} decorative />
                  <span className="min-w-0 flex-1 truncate font-medium">{organization.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Card>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="font-medium">{t('onboarding.create.title')}</h2>
            <p className="text-muted-foreground">{t('onboarding.create.description')}</p>
          </div>
          <Button asChild className="w-full sm:w-auto">
            <Link to="/onboarding/new">{t('onboarding.create.action')}</Link>
          </Button>
        </CardContent>
      </Card>
      <IncomingInvitations />
    </div>
  );
}
