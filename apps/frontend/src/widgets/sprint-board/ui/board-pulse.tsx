import type { Sprint } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { PulseCardiogram, PulseHeart, PulseZoneLabel, sprintPulseQuery } from '@/entities/pulse';
import { Button } from '@/shared/ui/button';
import { Skeleton } from '@/shared/ui/skeleton';

interface BoardPulseProps {
  organizationId: string;
  projectKey: string;
  sprint: Sprint;
}

/** The Pulse in the head of the board. It loads apart from the board and leads to the reasons. */
export function BoardPulse({ organizationId, projectKey, sprint }: BoardPulseProps) {
  const { t } = useTranslation('pulse');
  const {
    data: pulse,
    errorUpdatedAt,
    refetch,
  } = useQuery(sprintPulseQuery(organizationId, projectKey, sprint.id));
  // A failed refetch keeps the loaded score on the screen. Without data, a new poll clears the
  // error of the query, so the time of the last error keeps the message and its button in place.
  if (!pulse && errorUpdatedAt) {
    return (
      <div role="alert" className="mt-2 flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2">
        <p className="text-destructive">{t('failed')}</p>
        <Button variant="outline" size="sm" onClick={() => void refetch()}>
          {t('retry')}
        </Button>
      </div>
    );
  }
  if (!pulse) {
    return (
      <div aria-busy="true" className="@container mt-2">
        {/* The widget wraps to two rows below this width. The longest zone name in Russian sets it. */}
        <Skeleton className="h-20.5 w-72 max-w-full @min-[421px]:h-14" />
      </div>
    );
  }
  return (
    <Link
      to={`../sprints/${sprint.number}`}
      className="mt-2 flex min-h-14 w-fit max-w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-border px-3 py-2 transition-colors duration-micro outline-none hover:border-border-strong focus-visible:ring-3 focus-visible:ring-ring"
    >
      {/* The hidden words complete the name of the link. Flex layout drops the spaces between parts. */}
      <span className="sr-only">{t('widget.prefix')}</span>{' '}
      <span className="flex items-center gap-2">
        <PulseHeart pulse={pulse} className="size-5" />
        <span className="font-display text-2xl leading-none font-bold tabular-nums">
          {pulse.score}
        </span>
      </span>{' '}
      <span className="sr-only">{t('widget.outOf')}</span> <PulseZoneLabel zone={pulse.zone} />
      <PulseCardiogram
        live
        variant="compact"
        days={pulse.cardiogram.days}
        currentDay={pulse.cardiogram.today}
      />
    </Link>
  );
}
