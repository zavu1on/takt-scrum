import type { MyOrganizationsResponse } from '@takt/contracts';
import { Loader2, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui/button';
import { useLoadExampleProject } from '../api/use-load-example-project';

/** «Загрузить пример»: creates the example project in the interface language. */
export function LoadExampleProjectButton({
  organization,
}: {
  organization: MyOrganizationsResponse[number];
}) {
  const { t, i18n } = useTranslation('organizations');
  const load = useLoadExampleProject(organization);
  return (
    <Button
      variant="outline"
      disabled={load.isPending}
      onClick={() => load.mutate({ locale: i18n.language === 'en' ? 'en' : 'ru' })}
    >
      {load.isPending ? (
        <Loader2 data-icon="inline-start" className="animate-spin" />
      ) : (
        <Sparkles data-icon="inline-start" />
      )}
      {t('home.empty.loadExample')}
    </Button>
  );
}
