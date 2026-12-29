import type { SprintOverviewResponse } from '@takt/contracts';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { sprintReadiness, type SprintReadinessItem } from '@/entities/sprint';
import { Button } from '@/shared/ui/button';

function ReadinessRow({ item }: { item: SprintReadinessItem }) {
  const { t } = useTranslation('sprints');
  const Icon = item.passed ? CircleCheck : CircleAlert;
  const detail =
    item.id === 'allEstimated' && item.unestimated > 0
      ? t('overview.readiness.unestimated', { number: item.unestimated })
      : item.id === 'withinVelocity'
        ? t('overview.readiness.velocity', {
            count: item.velocitySprints,
            points: item.points,
            velocity: item.velocity,
          })
        : null;
  return (
    <li className="flex gap-3">
      <Icon
        aria-hidden
        className={
          item.passed ? 'mt-0.5 size-5 shrink-0' : 'mt-0.5 size-5 shrink-0 text-destructive'
        }
      />
      <div className="flex min-w-0 flex-col">
        <span>
          <span className="sr-only">
            {item.passed ? t('overview.readiness.done') : t('overview.readiness.notDone')}{' '}
          </span>
          {t(`overview.readiness.${item.id}`)}
        </span>
        {detail && <span className="text-sm text-muted-foreground">{detail}</span>}
      </div>
    </li>
  );
}

/** The readiness checklist of a planned sprint. The sprint itself starts in the backlog. */
export function ReadinessChecklist({ overview }: { overview: SprintOverviewResponse }) {
  const { t } = useTranslation('sprints');
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col items-start gap-3">
      <h3 id={headingId} className="font-display text-lg leading-tight font-bold">
        {t('overview.readiness.title')}
      </h3>
      <ul className="flex flex-col gap-3">
        {sprintReadiness(overview).map((item) => (
          <ReadinessRow key={item.id} item={item} />
        ))}
      </ul>
      <Button asChild variant="outline">
        <Link to="../backlog">{t('overview.readiness.toBacklog')}</Link>
      </Button>
    </section>
  );
}
