import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TriangleAlert } from 'lucide-react';
import type { BacklogResponse, SprintBacklogSection } from '@takt/contracts';
import { CreateSprintButton } from '@/features/create-sprint';
import { matchesBacklogFilter, useResolvedBacklogFilter } from '@/features/filter-issues';
import { SectionIssueList, useSprintZoneRef } from '@/features/rank-issue';
import { backlogQuery, sectionTotals } from '@/entities/issue';
import { StartSprintButton } from '@/features/start-sprint';
import {
  displayVelocity,
  formatSprintDates,
  isSprintOverloaded,
  plannedSprintSections,
  SprintPageLink,
} from '@/entities/sprint';
import { cn } from '@/shared/lib/utils';
import { Alert, AlertDescription } from '@/shared/ui/alert';
import { Expandable } from '@/shared/ui/expandable';

interface PlannedSprintSectionsProps {
  organizationId: string;
  projectKey: string;
  /** Whether the user has `manage_sprints` in the project. */
  canManageSprints: boolean;
  /** Whether the user has `rank_backlog` in the project. */
  canRank: boolean;
  /** The key of the issue whose card is open: its row is marked as current. */
  openIssueKey?: string;
  /** Called with the key of the row that was clicked or confirmed by `Enter`. */
  onOpenIssue?: (issueKey: string) => void;
}

interface SprintSectionProps {
  organizationId: string;
  projectKey: string;
  section: SprintBacklogSection;
  backlog: BacklogResponse;
  canManageSprints: boolean;
  canRank: boolean;
  openIssueKey?: string;
  onOpenIssue?: (issueKey: string) => void;
}

function SprintSection({
  organizationId,
  projectKey,
  section,
  backlog,
  canManageSprints,
  canRank,
  openIssueKey,
  onOpenIssue,
}: SprintSectionProps) {
  const { t, i18n } = useTranslation(['backlog', 'sprints']);
  const headingId = useId();
  const contentId = useId();
  const [open, setOpen] = useState(true);
  const { sprint } = section;
  const { filter, isActive: filtered } = useResolvedBacklogFilter(organizationId, projectKey);
  const visible = section.issues.filter((issue) => matchesBacklogFilter(issue, filter));
  const totals = sectionTotals(visible);
  // The warning counts the whole sprint, also the issues that the filter hides.
  const overloaded = isSprintOverloaded(
    sectionTotals(section.issues).storyPoints,
    backlog.velocity,
  );
  const velocity = displayVelocity(backlog.velocity);
  const zoneRef = useSprintZoneRef();
  return (
    <section ref={zoneRef} aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-80">
          <h2 id={headingId} className="font-display text-xl leading-tight font-bold">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={contentId}
              onClick={() => setOpen((value) => !value)}
              className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-1 rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring"
            >
              <ChevronDown
                aria-hidden
                className={cn(
                  'size-4 shrink-0 self-center transition-transform duration-(--duration-micro) ease-(--ease-soft)',
                  !open && '-rotate-90',
                )}
              />
              <span className="max-w-[calc(100%-1.75rem)] min-w-0 wrap-anywhere">
                {sprint.name}
              </span>
              <span className="text-sm font-normal text-muted-foreground">
                {formatSprintDates(sprint.startDate, sprint.endDate, i18n.language)}
              </span>
              <span className="ml-auto text-sm font-normal text-muted-foreground">
                {filtered
                  ? t('backlog:totalsFiltered', {
                      shown: totals.count,
                      count: section.issues.length,
                      points: totals.storyPoints,
                    })
                  : t('backlog:totals', { count: totals.count, points: totals.storyPoints })}
                {velocity !== null && (
                  <>
                    {' · '}
                    <span className="inline-block">
                      {t('sprints:section.velocity', {
                        count: backlog.velocitySprints,
                        points: velocity,
                      })}
                    </span>
                  </>
                )}
              </span>
            </button>
          </h2>
        </div>
        <SprintPageLink sprint={sprint} />
        {canManageSprints && (
          <StartSprintButton
            organizationId={organizationId}
            projectKey={projectKey}
            section={section}
            backlog={backlog}
          />
        )}
      </div>
      {overloaded && (
        <Alert role="status">
          <TriangleAlert aria-hidden />
          <AlertDescription>{t('sprints:section.overload')}</AlertDescription>
        </Alert>
      )}
      <Expandable id={contentId} open={open}>
        <SectionIssueList
          sprintId={sprint.id}
          sectionName={sprint.name}
          label={sprint.name}
          issues={visible}
          matches={(issue) => matchesBacklogFilter(issue, filter)}
          canRank={canRank}
          backlog={backlog}
          openIssueKey={openIssueKey}
          onOpenIssue={onOpenIssue}
          empty={
            <p className="px-3 py-6 text-center text-muted-foreground">
              {section.issues.length === 0
                ? t('sprints:section.empty')
                : t('backlog:filters.noMatch')}
            </p>
          }
        />
      </Expandable>
    </section>
  );
}

/** The sections of planned sprints (not the active one) above the «Бэклог» section, with the «Создать спринт» button. */
export function PlannedSprintSections({
  organizationId,
  projectKey,
  canManageSprints,
  canRank,
  openIssueKey,
  onOpenIssue,
}: PlannedSprintSectionsProps) {
  const { data, isFetched } = useQuery(backlogQuery(organizationId, projectKey));
  // The button waits for the first load too: it would jump once the sections appear around it.
  // Not `isPending`: a retry after a failure is pending again and would close an open dialog.
  if (!isFetched) return null;
  const sprints = data ? plannedSprintSections(data) : [];
  if (!canManageSprints && sprints.length === 0) return null;
  return (
    <>
      {canManageSprints && (
        <div className="flex justify-end">
          <CreateSprintButton organizationId={organizationId} projectKey={projectKey} />
        </div>
      )}
      {data &&
        sprints.map((section) => (
          <SprintSection
            key={section.sprint.id}
            organizationId={organizationId}
            projectKey={projectKey}
            section={section}
            backlog={data}
            canManageSprints={canManageSprints}
            canRank={canRank}
            openIssueKey={openIssueKey}
            onOpenIssue={onOpenIssue}
          />
        ))}
    </>
  );
}
