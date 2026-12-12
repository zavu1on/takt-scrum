import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { linkedAccountsQuery, useCurrentUser } from '@/entities/session';
import { DeleteAccountButton } from '@/features/delete-account';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';

/** The «Аккаунт» section: the danger zone with account deletion. */
export function AccountSettings() {
  const { t } = useTranslation('account');
  const { t: tCommon } = useTranslation();
  const { data: user } = useCurrentUser();
  const { data: linked } = useQuery(linkedAccountsQuery);

  const heading = (
    <h2 id="account-heading" className="text-lg font-semibold">
      {tCommon('settings.sections.account')}
    </h2>
  );

  if (!user || !linked) {
    return (
      <div aria-busy="true" className="flex flex-col gap-4">
        {heading}
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  return (
    <section aria-labelledby="account-heading" className="flex flex-col gap-4">
      {heading}
      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle>{t('title')}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-4">
          <div className="flex flex-col gap-1 text-sm text-muted-foreground">
            <p>{t('description')}</p>
            <p>{t('emailNote', { email: user.email })}</p>
          </div>
          <DeleteAccountButton hasPassword={linked.includes('credential')} />
        </CardContent>
      </Card>
    </section>
  );
}
