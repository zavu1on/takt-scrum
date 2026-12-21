import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/shared/ui/button';

/** Shown instead of the columns when the project has no active sprint. */
export function BoardEmptyState() {
  const { t } = useTranslation('board');
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-6">
      <p className="font-display text-xl leading-tight font-bold">{t('empty.title')}</p>
      <Button asChild>
        <Link to="../backlog">{t('empty.action')}</Link>
      </Button>
    </div>
  );
}
