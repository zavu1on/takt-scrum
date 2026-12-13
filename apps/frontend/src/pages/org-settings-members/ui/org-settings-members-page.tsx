import { useTranslation } from 'react-i18next';
import { MembersTable } from '@/widgets/members-table';

/** The `/o/:orgSlug/settings/members` page. */
export function OrgSettingsMembersPage() {
  const { t } = useTranslation('organizations');
  return (
    <section aria-labelledby="org-members-heading" className="flex flex-col gap-4">
      <h2 id="org-members-heading" className="text-lg font-semibold">
        {t('settings.members.title')}
      </h2>
      <MembersTable />
    </section>
  );
}
