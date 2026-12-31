import type { MyOrganizationsResponse } from '@takt/contracts';
import { Loader2, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toLocale } from '@/shared/i18n';
import { Button } from '@/shared/ui/button';
import { useIsLoadingExampleProject, useLoadExampleProject } from '../api/use-load-example-project';

/** «Загрузить пример»: creates the example project in the interface language. */
export function LoadExampleProjectButton({
  organization,
}: {
  organization: MyOrganizationsResponse[number];
}) {
  const { t, i18n } = useTranslation('organizations');
  const load = useLoadExampleProject(organization);
  // Not `load.isPending`: the request may come from a home that was left since then.
  const isLoading = useIsLoadingExampleProject(organization.id);
  return (
    <Button
      variant="outline"
      disabled={isLoading}
      onClick={() => load.mutate({ locale: toLocale(i18n.language) })}
    >
      {isLoading ? (
        <Loader2 data-icon="inline-start" className="animate-spin" />
      ) : (
        <Sparkles data-icon="inline-start" />
      )}
      {t('home.empty.loadExample')}
    </Button>
  );
}
