import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { PulseScore, sprintPulseQuery } from '@/entities/pulse';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { Skeleton } from '@/shared/ui/skeleton';

interface SprintPulseProps {
  organizationId: string;
  projectKey: string;
  sprintId: string;
}

/** The section of the Pulse of an active sprint. It loads apart from the rest of the page. */
export function SprintPulse({ organizationId, projectKey, sprintId }: SprintPulseProps) {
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
          {/* A failed refetch keeps the loaded score on the screen. */}
          {pulse.data ? (
            <PulseScore pulse={pulse.data} />
          ) : pulse.error ? (
            <Alert variant="destructive">
              <AlertTitle>{t('failed')}</AlertTitle>
              <AlertDescription>
                <Button variant="outline" size="sm" onClick={() => void pulse.refetch()}>
                  {t('retry')}
                </Button>
              </AlertDescription>
            </Alert>
          ) : (
            <div aria-busy="true" className="flex justify-between gap-4">
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-6 w-32" />
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
