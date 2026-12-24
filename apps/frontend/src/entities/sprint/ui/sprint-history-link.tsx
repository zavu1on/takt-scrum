import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';

/**
 * The link to the history of the sprints. The address is relative, so the route that shows it must
 * be a child of the project route.
 */
export function SprintHistoryLink({ className }: { className?: string }) {
  const { t } = useTranslation('sprints');
  return (
    <Button asChild variant="link" size="sm" className={cn('h-auto px-0', className)}>
      <Link to="../sprints">{t('history.link')}</Link>
    </Button>
  );
}
