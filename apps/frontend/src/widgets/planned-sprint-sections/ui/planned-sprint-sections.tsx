import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SprintBacklogSection } from '@takt/contracts';
import { CreateSprintButton } from '@/features/create-sprint';
import { backlogQuery, sectionTotals } from '@/entities/issue';
import { formatSprintDates } from '@/entities/sprint';
import { cn } from '@/shared/lib/utils';
import { Expandable } from '@/shared/ui/expandable';

interface PlannedSprintSectionsProps {
  organizationId: string;
  projectKey: string;
  /** Whether the user has `manage_sprints` in the project. */
  canManageSprints: boolean;
}

function SprintSection({ section }: { section: SprintBacklogSection }) {
  const { t, i18n } = useTranslation(['backlog', 'sprints']);
  const headingId = useId();
  const contentId = useId();
  const [open, setOpen] = useState(true);
  const { sprint } = section;
  const totals = sectionTotals(section.issues);
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="font-display text-xl leading-tight font-bold">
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
          <span>{sprint.name}</span>
          <span className="text-sm font-normal text-muted-foreground">
            {formatSprintDates(sprint.startDate, sprint.endDate, i18n.language)}
          </span>
          <span className="ml-auto text-sm font-normal text-muted-foreground">
            {t('backlog:totals', { count: totals.count, points: totals.storyPoints })}
          </span>
        </button>
      </h2>
      <Expandable id={contentId} open={open}>
        {section.issues.length === 0 && (
          <p className="px-3 py-6 text-center text-muted-foreground">
            {t('sprints:section.empty')}
          </p>
        )}
      </Expandable>
    </section>
  );
}

/** The sections of planned sprints above the «Бэклог» section, with the «Создать спринт» button. */
export function PlannedSprintSections({
  organizationId,
  projectKey,
  canManageSprints,
}: PlannedSprintSectionsProps) {
  const { data } = useQuery(backlogQuery(organizationId, projectKey));
  const sprints = (data?.sections ?? []).filter(
    (section): section is SprintBacklogSection => section.kind === 'sprint',
  );
  if (!canManageSprints && sprints.length === 0) return null;
  return (
    <>
      {canManageSprints && (
        <div className="flex justify-end">
          <CreateSprintButton organizationId={organizationId} projectKey={projectKey} />
        </div>
      )}
      {sprints.map((section) => (
        <SprintSection key={section.sprint.id} section={section} />
      ))}
    </>
  );
}
