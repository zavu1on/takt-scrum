import type { Sprint } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { formatSprintDates, SprintDaysLeftText } from '@/entities/sprint';
import { Badge } from '@/shared/ui/badge';

interface SprintOverviewHeaderProps {
  sprint: Sprint;
  /** The time zone of the organization. */
  timeZone: string;
}

/** The name, status, dates and goal of the sprint. */
export function SprintOverviewHeader({ sprint, timeZone }: SprintOverviewHeaderProps) {
  const { t, i18n } = useTranslation('sprints');
  return (
    <header className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="min-w-0 font-display text-xl leading-tight font-bold break-words">
          {sprint.name}
        </h2>
        <Badge variant="secondary">{t(`overview.status.${sprint.status}`)}</Badge>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span>{formatSprintDates(sprint.startDate, sprint.endDate, i18n.language)}</span>
        {sprint.status === 'active' && (
          <span>
            <SprintDaysLeftText endDate={sprint.endDate} timeZone={timeZone} />
          </span>
        )}
      </p>
      {sprint.goal && <p className="break-words">{sprint.goal}</p>}
    </header>
  );
}
