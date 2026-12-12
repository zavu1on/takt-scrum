import { ShieldAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/shared/ui/button';

/** The «Недостаточно прав» state of a settings section, for a role without access or a `403` answer. */
export function OrgSettingsForbidden({ slug }: { slug: string }) {
  const { t } = useTranslation('organizations');
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border p-6">
      <ShieldAlert className="size-6 text-muted-foreground" aria-hidden />
      <h2 className="text-lg font-semibold">{t('settings.forbidden.title')}</h2>
      <p className="text-sm text-muted-foreground">{t('settings.forbidden.description')}</p>
      <Button asChild variant="outline">
        <Link to={`/o/${slug}/settings/general`}>{t('settings.forbidden.action')}</Link>
      </Button>
    </div>
  );
}
