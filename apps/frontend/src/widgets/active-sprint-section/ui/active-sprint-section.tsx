import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { matchesBacklogFilter, useResolvedBacklogFilter } from '@/features/filter-issues';
import { SectionIssueList, useSprintZoneRef } from '@/features/rank-issue';
import { backlogQuery, sectionTotals } from '@/entities/issue';
import {
  formatSprintDates,
  isActiveSprintSection,
  SprintPageLink,
  SprintScopeLine,
  sprintScopeSummary,
} from '@/entities/sprint';
import { cn } from '@/shared/lib/utils';
import { Badge } from '@/shared/ui/badge';
import { Expandable } from '@/shared/ui/expandable';

interface ActiveSprintSectionProps {
  organizationId: string;
  projectKey: string;
  /** Whether the user has `rank_backlog` in the project. */
  canRank: boolean;
  /** The key of the issue whose card is open: its row is marked as current. */
  openIssueKey?: string;
  /** Called with the key of the row that was clicked or confirmed by `Enter`. */
  onOpenIssue?: (issueKey: string) => void;
}

/**
 * The section of the active sprint above the planned ones. It has no start button, velocity or
 * warning. Under the goal it shows the points committed at the start and the scope now of all its
 * issues, whatever the filter shows. Its rows are dragged and moved like the rows of a planned sprint.
 */
export function ActiveSprintSection({
  organizationId,
  projectKey,
  canRank,
  openIssueKey,
  onOpenIssue,
}: ActiveSprintSectionProps) {
  const { t, i18n } = useTranslation(['backlog', 'sprints']);
  const zoneRef = useSprintZoneRef();
  const headingId = useId();
  const contentId = useId();
  const [open, setOpen] = useState(true);
  const { data } = useQuery(backlogQuery(organizationId, projectKey));
  const { filter, isActive: filtered } = useResolvedBacklogFilter(organizationId, projectKey);
  const section = data?.sections.find(isActiveSprintSection);
  if (!data || section?.kind !== 'sprint') return null;
  const { sprint } = section;
  const visible = section.issues.filter((issue) => matchesBacklogFilter(issue, filter));
  const totals = sectionTotals(visible);
  const scope = sprintScopeSummary(section);
  return (
    <section ref={zoneRef} aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
          <h2
            id={headingId}
            className="min-w-0 flex-1 basis-80 font-display text-xl leading-tight font-bold"
          >
            <button
              type="button"
              aria-expanded={open}
              aria-controls={contentId}
              onClick={() => setOpen((value) => !value)}
              className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-1 rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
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
              <Badge variant="secondary" className="self-center">
                {t('sprints:section.active')}
              </Badge>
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
              </span>
            </button>
          </h2>
          <SprintPageLink sprint={sprint} className="max-md:ml-7" />
        </div>
        {sprint.goal && (
          <p className="pl-7 text-sm wrap-anywhere text-muted-foreground">
            {t('sprints:section.goal', { goal: sprint.goal })}
          </p>
        )}
        <SprintScopeLine scope={scope} className="pl-7 text-sm text-muted-foreground" />
      </div>
      <Expandable id={contentId} open={open}>
        <SectionIssueList
          sprintId={sprint.id}
          sectionName={sprint.name}
          label={sprint.name}
          issues={visible}
          matches={(issue) => matchesBacklogFilter(issue, filter)}
          canRank={canRank}
          backlog={data}
          openIssueKey={openIssueKey}
          onOpenIssue={onOpenIssue}
          empty={
            <p className="px-3 py-6 text-center text-muted-foreground">
              {t('backlog:filters.noMatch')}
            </p>
          }
        />
      </Expandable>
    </section>
  );
}
