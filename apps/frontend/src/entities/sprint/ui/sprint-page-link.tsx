import type { Sprint } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';

/**
 * The link from a section of the backlog to the page of its sprint. The address is relative, so
 * the route that shows it must be a child of the project route.
 */
export function SprintPageLink({ sprint, className }: { sprint: Sprint; className?: string }) {
  const { t } = useTranslation('sprints');
  return (
    <Button asChild variant="link" size="sm" className={cn('h-auto px-0', className)}>
      <Link
        to={`../sprints/${sprint.number}`}
        aria-label={t('section.pageLinkLabel', { name: sprint.name })}
      >
        {t('section.pageLink')}
      </Link>
    </Button>
  );
}
