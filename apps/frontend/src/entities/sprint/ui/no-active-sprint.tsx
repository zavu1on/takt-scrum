import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/shared/ui/button';

/**
 * The empty state of a project without an active sprint, with the link to the backlog. The link is
 * relative, so the route that shows it must be a child of the project route.
 */
export function NoActiveSprint() {
  const { t } = useTranslation('sprints');
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-6">
      <p className="font-display text-xl leading-tight font-bold">{t('noActive.title')}</p>
      <Button asChild>
        <Link to="../backlog">{t('noActive.action')}</Link>
      </Button>
    </div>
  );
}
