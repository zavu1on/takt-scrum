import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate, useParams } from 'react-router';
import { useOrganizations } from '@/entities/organization';
import { CreateProjectForm } from '@/features/create-project';
import { Button } from '@/shared/ui/button';
import { Card, CardContent, CardHeader } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';

/** Step 3 of the wizard: create the first project or skip. The address keeps the step after a reload. */
export function OnboardingFirstProjectPage() {
  const { t } = useTranslation('organizations');
  const { orgSlug } = useParams();
  const navigate = useNavigate();
  const { data: organizations, isPending } = useOrganizations();
  const organization = organizations?.find((item) => item.slug === orgSlug);

  if (isPending) {
    return (
      <div
        aria-busy="true"
        className="mx-auto flex w-full max-w-120 flex-col gap-4 px-4 py-8 md:px-6"
      >
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    );
  }
  if (!organization) return <Navigate to="/onboarding" replace />;

  const openOrganization = () => void navigate(`/o/${organization.slug}`);

  return (
    <div className="mx-auto flex w-full max-w-120 flex-col gap-4 px-4 py-8 md:px-6">
      <p className="text-sm font-medium text-muted-foreground">{t('firstProject.step')}</p>
      <Card>
        <CardHeader>
          <h1 className="font-heading text-base leading-snug font-medium">
            {t('firstProject.title')}
          </h1>
          <p className="text-sm text-muted-foreground">{t('firstProject.description')}</p>
        </CardHeader>
        <CardContent>
          <CreateProjectForm
            organizationId={organization.id}
            onCreated={(project) =>
              void navigate(`/o/${organization.slug}/p/${project.key}/backlog`)
            }
            onForbidden={openOrganization}
            secondaryAction={
              <Button type="button" variant="ghost" onClick={openOrganization}>
                {t('firstProject.skip')}
              </Button>
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
