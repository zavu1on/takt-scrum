import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { canManage, organizationQuery, useCurrentOrganization } from '@/entities/organization';
import { ChangeOrganizationLogo } from '@/features/change-organization-logo';
import { LeaveOrganizationButton } from '@/features/leave-organization';
import { TransferOwnershipButton } from '@/features/transfer-ownership';
import { UpdateOrganizationSettingsForm } from '@/features/update-organization-settings';
import { ApiRequestError } from '@/shared/api/http';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';

function GeneralSettingsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <Card>
        <CardContent className="flex items-center gap-4">
          <Skeleton className="size-16 shrink-0 rounded-md" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-8 w-48" />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex flex-col gap-5">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-9 w-full" />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

/** The «Основное» section of the organization settings: the settings form, the logo and the danger zone. */
export function OrganizationGeneralSettings() {
  const { t } = useTranslation('organizations');
  const { organization: listed } = useCurrentOrganization();
  const { data: organization, error } = useQuery({
    ...organizationQuery(listed?.id ?? ''),
    enabled: !!listed,
  });

  if (error instanceof ApiRequestError) throw error;
  if (!organization) return <GeneralSettingsSkeleton />;

  const isManager = canManage(organization.role);

  return (
    <section aria-labelledby="org-general-heading" className="flex flex-col gap-4 pb-20">
      <h2 id="org-general-heading" className="text-lg font-semibold">
        {t('settings.general.title')}
      </h2>
      <Card>
        <CardContent>
          <ChangeOrganizationLogo organization={organization} canEdit={isManager} />
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <UpdateOrganizationSettingsForm
            key={organization.id}
            organization={organization}
            readOnly={!isManager}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-destructive">{t('settings.danger.title')}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-3">
          {organization.role === 'owner' ? (
            <>
              <p className="text-sm text-muted-foreground">{t('settings.danger.ownerHint')}</p>
              <TransferOwnershipButton organizationId={organization.id} />
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">{t('settings.danger.leaveHint')}</p>
              <LeaveOrganizationButton organization={organization} />
            </>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
