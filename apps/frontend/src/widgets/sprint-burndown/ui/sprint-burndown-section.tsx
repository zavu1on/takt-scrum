import type { Sprint } from '@takt/contracts';
import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { SprintBurndownChart, sprintBurndownQuery } from '@/entities/sprint';
import { ApiRequestError } from '@/shared/api/http';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Label } from '@/shared/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { Skeleton } from '@/shared/ui/skeleton';
import { BurndownDays } from './burndown-days';
import { BurndownLegend } from './burndown-legend';
import { BurndownNotes } from './burndown-notes';
import { BurndownScopeChanges } from './burndown-scope-changes';

/** Stands in for the chart, its dates and the legend. */
function BurndownSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-2">
      <Skeleton className="h-48 w-full sm:h-64" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-3/4" />
    </div>
  );
}

interface BurndownProps {
  orgId: string;
  projectKey: string;
  sprintNumber: number;
}

/** The chart of one sprint with its legend and the details under it. */
function Burndown({ orgId, projectKey, sprintNumber }: BurndownProps) {
  const { t } = useTranslation('reports');
  const burndown = useQuery(sprintBurndownQuery(orgId, projectKey, sprintNumber));
  // A retry cannot make the sprint shorter, so there is no button for it.
  if (
    burndown.error instanceof ApiRequestError &&
    burndown.error.apiError.code === 'SPRINT_TOO_LONG'
  ) {
    return <p>{t('burndown.tooLong')}</p>;
  }
  return (
    <>
      {burndown.isError && (
        <Alert variant="destructive">
          <AlertTitle>{t('burndown.error.title')}</AlertTitle>
          <AlertDescription>
            <Button variant="outline" size="sm" onClick={() => void burndown.refetch()}>
              {t('burndown.error.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {burndown.data ? (
        <>
          <SprintBurndownChart burndown={burndown.data} />
          <BurndownLegend withScopeChanges={burndown.data.scopeChanges.length > 0} />
          <BurndownNotes burndown={burndown.data} />
          <BurndownDays burndown={burndown.data} />
          <BurndownScopeChanges changes={burndown.data.scopeChanges} />
        </>
      ) : (
        !burndown.isError && <BurndownSkeleton />
      )}
    </>
  );
}

interface SprintBurndownSectionProps {
  orgId: string;
  projectKey: string;
  /** The started sprints to choose from. */
  sprints: Sprint[];
  /** The sprint to show; undefined when the chosen one is not among the started sprints. */
  sprint: Sprint | undefined;
  onSelect: (sprintNumber: number) => void;
}

/** The «Burndown» section of the reports with the choice of the sprint. */
export function SprintBurndownSection({
  orgId,
  projectKey,
  sprints,
  sprint,
  onSelect,
}: SprintBurndownSectionProps) {
  const { t } = useTranslation('reports');
  const titleId = useId();
  const selectId = useId();
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <h3 id={titleId} className="font-display text-lg leading-tight font-bold">
        {t('burndown.title')}
      </h3>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={selectId}>{t('burndown.sprint')}</Label>
        {/* An empty value keeps the list controlled when there is no sprint to mark. */}
        <Select
          value={sprint ? String(sprint.number) : ''}
          onValueChange={(value) => onSelect(Number(value))}
        >
          {/* A long name ends with an ellipsis: the value is a flex box by default, which cannot. */}
          <SelectTrigger
            id={selectId}
            className="w-full min-w-0 *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate sm:w-64"
          >
            <SelectValue placeholder={t('burndown.choose')} />
          </SelectTrigger>
          <SelectContent>
            {sprints.map(({ number, name }) => (
              <SelectItem key={number} value={String(number)}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {sprint ? (
        <Burndown orgId={orgId} projectKey={projectKey} sprintNumber={sprint.number} />
      ) : (
        <p>{t('burndown.notFound')}</p>
      )}
    </section>
  );
}
