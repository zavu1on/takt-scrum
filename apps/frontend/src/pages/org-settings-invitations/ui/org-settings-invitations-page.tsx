import { useTranslation } from 'react-i18next';
import { InvitationsPanel } from '@/widgets/invitations-panel';

/** The `/o/:orgSlug/settings/invitations` page. The shell shows «Недостаточно прав» to a member before this page renders. */
export function OrgSettingsInvitationsPage() {
  const { t } = useTranslation('invitations');
  return (
    <section aria-labelledby="org-invitations-heading" className="flex flex-col gap-4">
      <h2 id="org-invitations-heading" className="text-lg font-semibold">
        {t('title')}
      </h2>
      <InvitationsPanel />
    </section>
  );
}
