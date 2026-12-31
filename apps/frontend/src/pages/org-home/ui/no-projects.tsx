import type { MyOrganizationsResponse } from '@takt/contracts';
import { FolderKanban, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  LoadExampleProjectButton,
  useIsLoadingExampleProject,
} from '@/features/load-example-project';
import { Button } from '@/shared/ui/button';

/** The home of an organization without projects: the first step, or who can take it. */
export function NoProjects({
  organization,
  onCreate,
}: {
  organization: MyOrganizationsResponse[number];
  onCreate?: () => void;
}) {
  const { t } = useTranslation('organizations');
  // The new project would take the user away from an open dialog.
  const isLoadingExample = useIsLoadingExampleProject(organization.id);
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-12 text-center">
      <FolderKanban aria-hidden className="size-8 text-muted-foreground" />
      <h2 className="font-medium">{t(onCreate ? 'home.empty.title' : 'home.empty.noneTitle')}</h2>
      {onCreate ? (
        <div className="flex flex-wrap justify-center gap-2">
          <Button disabled={isLoadingExample} onClick={onCreate}>
            <Plus data-icon="inline-start" />
            {t('home.empty.create')}
          </Button>
          <LoadExampleProjectButton organization={organization} />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t('home.empty.noneDescription')}</p>
      )}
    </div>
  );
}
