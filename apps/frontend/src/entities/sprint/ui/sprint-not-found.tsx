import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/shared/ui/button';

/** Says that the project has no sprint with the number of the address, and leads to the backlog. */
export function SprintNotFound() {
  const { t } = useTranslation('sprints');
  return (
    <section className="flex flex-col items-start gap-4">
      <h2 className="font-display text-xl leading-tight font-bold">
        {t('overview.notFound.title')}
      </h2>
      <Button asChild>
        <Link to="../backlog">{t('overview.notFound.toBacklog')}</Link>
      </Button>
    </section>
  );
}
