import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { PulseCardiogram, PulseDays, PulseScore, sprintPulseQuery } from '@/entities/pulse';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';
import { PulseBreakdown } from './pulse-breakdown';
import { PulseReasons } from './pulse-reasons';

interface SprintPulseProps {
  organizationId: string;
  projectKey: string;
  sprintId: string;
  /** The address of the card of an issue with this key. */
  issueHref: (key: string) => string;
}

/** The section of the Pulse of an active sprint. It loads apart from the rest of the page. */
export function SprintPulse({ organizationId, projectKey, sprintId, issueHref }: SprintPulseProps) {
  const { t } = useTranslation('pulse');
  const headingId = useId();
  const pulse = useQuery(sprintPulseQuery(organizationId, projectKey, sprintId));
  return (
    <section aria-labelledby={headingId}>
      <Card>
        <CardContent className="flex flex-col gap-3">
          <h3 id={headingId} className="font-display text-lg leading-tight font-bold">
            {t('title')}
          </h3>
          {/* A failed refetch keeps the loaded score on the screen. Without data, a new poll clears
              the error of the query, so the time of the last error keeps the block in place. */}
          {pulse.data ? (
            <>
              <PulseScore pulse={pulse.data} />
              <PulseCardiogram
                live
                days={pulse.data.cardiogram.days}
                currentDay={pulse.data.cardiogram.today}
                description={t('cardiogram.description', {
                  score: pulse.data.cardiogram.days.find(
                    ({ date }) => date === pulse.data.cardiogram.today,
                  )?.score,
                })}
              />
              <PulseDays
                days={pulse.data.cardiogram.days}
                lastDay={pulse.data.cardiogram.today}
                lastDayLabel={t('days.today')}
              />
              <PulseReasons reasons={pulse.data.reasons} issueHref={issueHref} />
              <PulseBreakdown components={pulse.data.components} />
            </>
          ) : pulse.errorUpdatedAt ? (
            <Alert variant="destructive">
              <AlertTitle>{t('failed')}</AlertTitle>
              <AlertDescription>
                <Button variant="outline" size="sm" onClick={() => void pulse.refetch()}>
                  {t('retry')}
                </Button>
              </AlertDescription>
            </Alert>
          ) : (
            <div aria-busy="true" className="flex flex-col gap-3">
              <div className="flex justify-between gap-4">
                <Skeleton className="h-8 w-24" />
                <Skeleton className="h-6 w-32" />
              </div>
              {/* The place of the chart with its dates. */}
              <Skeleton className="h-30 w-full" />
              {/* The place of the button of the table by day. */}
              <Skeleton className="h-7 w-36" />
              {/* The place of the reasons. */}
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-2/3" />
              {/* The place of the button of the breakdown. */}
              <Skeleton className="h-7 w-40" />
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
