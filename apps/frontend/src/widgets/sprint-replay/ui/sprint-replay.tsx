import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ConfidenceTrend } from '@/entities/check-in';
import { sprintReplayQuery } from '@/entities/retro';
import { SprintCompletionLine, sprintOverviewQuery } from '@/entities/sprint';
import { cn } from '@/shared/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { Expandable } from '@/shared/ui/expandable';
import { Skeleton } from '@/shared/ui/skeleton';
import { ReplayCardiogram } from './replay-cardiogram';
import { ReplayScopeChanges } from './replay-scope-changes';
import { ReplayStuckIssues } from './replay-stuck-issues';

interface SprintReplayProps {
  organizationId: string;
  projectKey: string;
  /** The number as it stands in the address. */
  sprintNumber: string;
}

/** The message of one source of the section. The other source stays on the screen. */
function FailedPart({ title, onRetry }: { title: string; onRetry: () => void }) {
  const { t } = useTranslation('retro');
  return (
    <Alert variant="destructive">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t('error.retry')}
        </Button>
      </AlertDescription>
    </Alert>
  );
}

/** The place of the chart with the trend and of the two lists. */
function FactsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-40" />
        <Skeleton className="h-40" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
    </div>
  );
}

/** The facts of a completed sprint above its retro board. It loads apart from the board. */
export function SprintReplay({ organizationId, projectKey, sprintNumber }: SprintReplayProps) {
  const { t } = useTranslation('retro');
  const [open, setOpen] = useState(true);
  const headingId = useId();
  const contentId = useId();
  const replay = useQuery(sprintReplayQuery(organizationId, projectKey, sprintNumber));
  const overview = useQuery(sprintOverviewQuery(organizationId, projectKey, sprintNumber));
  // The sprint page shares this cache, so it may still hold the answer from when the sprint was
  // active. That one has no result and an old scope log: it counts as not loaded.
  const results = overview.data?.sprint.status === 'completed' ? overview.data : undefined;
  return (
    <section aria-labelledby={headingId}>
      <Card>
        <CardContent>
          <h3 id={headingId} className="font-display text-lg leading-tight font-bold">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={contentId}
              onClick={() => setOpen((value) => !value)}
              className="flex w-full items-center justify-between gap-2 rounded-sm text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {t('replay.title')}
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  'size-5 shrink-0 transition-transform duration-micro',
                  open && 'rotate-180',
                )}
              />
            </button>
          </h3>
          {/* The clipped area is wider than the content, so that focus rings at its edges show. */}
          <Expandable id={contentId} open={open} className="-mx-1">
            <div className="flex flex-col gap-6 px-1 pt-4 pb-1">
              {results ? (
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <SprintCompletionLine
                    committed={results.sprint.committedPoints ?? 0}
                    completed={results.completedPoints ?? 0}
                  />
                  <Button asChild variant="link" className="h-auto p-0">
                    <Link to={`../sprints/${sprintNumber}`}>{t('replay.report')}</Link>
                  </Button>
                </div>
              ) : overview.error ? (
                <FailedPart
                  title={t('replay.resultsFailed')}
                  onRetry={() => void overview.refetch()}
                />
              ) : (
                <div aria-busy="true">
                  <Skeleton className="h-6 w-80 max-w-full" />
                </div>
              )}
              {replay.data ? (
                <>
                  <div className="grid gap-6 lg:grid-cols-2">
                    <ReplayCardiogram replay={replay.data} />
                    <ConfidenceTrend
                      days={replay.data.confidenceTrend}
                      emptyText={t('replay.noData')}
                    />
                  </div>
                  <ReplayStuckIssues {...replay.data} />
                </>
              ) : replay.error ? (
                <FailedPart title={t('replay.factsFailed')} onRetry={() => void replay.refetch()} />
              ) : (
                <FactsSkeleton />
              )}
              {/* The message of a failed load stands once, in the place of the result. */}
              {results ? (
                <ReplayScopeChanges changes={results.scopeChanges} />
              ) : (
                !overview.error && (
                  <div aria-busy="true">
                    <Skeleton className="h-16" />
                  </div>
                )
              )}
            </div>
          </Expandable>
        </CardContent>
      </Card>
    </section>
  );
}
