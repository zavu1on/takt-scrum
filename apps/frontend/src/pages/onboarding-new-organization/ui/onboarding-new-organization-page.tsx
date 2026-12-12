import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { CreateOrganizationForm } from '@/features/create-organization';
import { Card, CardContent, CardHeader } from '@/shared/ui/card';

/** Step 1 of the wizard: the name and the address of the new organization. */
export function OnboardingNewOrganizationPage() {
  const { t } = useTranslation('organizations');
  const navigate = useNavigate();

  return (
    <div className="mx-auto flex w-full max-w-120 flex-col gap-4 px-4 py-8 md:px-6">
      <p className="text-sm font-medium text-muted-foreground">{t('create.step')}</p>
      <Card>
        <CardHeader>
          <h1 className="font-heading text-base leading-snug font-medium">{t('create.title')}</h1>
        </CardHeader>
        <CardContent>
          <CreateOrganizationForm
            onCreated={(organization) =>
              void navigate(`/onboarding/new/${organization.slug}/colleagues`)
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
