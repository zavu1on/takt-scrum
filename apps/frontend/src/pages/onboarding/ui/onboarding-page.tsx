import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useCurrentUser } from '@/entities/session';
import { UserAvatar } from '@/entities/user';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';

/** The welcome screen shown after sign-in. */
export function OnboardingPage() {
  const { t } = useTranslation();
  const { data: user, isPending } = useCurrentUser();

  if (isPending || !user) {
    return (
      <section
        aria-busy="true"
        className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 md:px-6"
      >
        <div className="flex flex-col gap-3">
          <Skeleton className="h-10 w-2/3 max-w-md" />
          <Skeleton className="h-5 w-1/2 max-w-sm" />
        </div>
        <Skeleton className="h-32 w-full rounded-xl" />
      </section>
    );
  }

  return (
    <section className="mx-auto flex w-full max-w-5xl animate-in flex-col gap-6 px-4 py-8 fade-in duration-(--duration-micro) md:px-6">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-2xl leading-tight font-bold md:text-[2rem] md:leading-10">
          {t('onboarding.greeting', { name: user.name })}
        </h1>
        <p className="text-muted-foreground">{t('onboarding.soon')}</p>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <UserAvatar user={user} decorative className="size-12" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="font-medium">{t('onboarding.profileCard.title')}</h2>
            <p className="text-muted-foreground">{t('onboarding.profileCard.description')}</p>
          </div>
          <Button asChild className="w-full sm:w-auto">
            <Link to="/me/profile">
              {t('onboarding.profileCard.action')}
              <ArrowRight data-icon="inline-end" />
            </Link>
          </Button>
        </CardContent>
      </Card>
    </section>
  );
}
