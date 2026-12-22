import type { Sprint } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { sprintDaysLeft } from '@/entities/sprint';

interface SprintBoardHeaderProps {
  sprint: Sprint;
  /** The time zone of the organization: it decides which day is today. */
  timeZone: string;
}

/** The head of the board: the name and the goal of the sprint and the days that are left. */
export function SprintBoardHeader({ sprint, timeZone }: SprintBoardHeaderProps) {
  const { t } = useTranslation('board');
  const left = sprintDaysLeft(sprint.endDate, new Date(), timeZone);
  const daysText =
    left.kind === 'left'
      ? t('header.daysLeft', { count: left.days })
      : left.kind === 'lastDay'
        ? t('header.lastDay')
        : t('header.overdue', { count: left.days });
  return (
    <header className="flex flex-col gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-display text-xl leading-tight font-bold">{sprint.name}</h2>
        <p className="text-sm text-muted-foreground">{daysText}</p>
      </div>
      {sprint.goal && <p className="text-muted-foreground">{sprint.goal}</p>}
    </header>
  );
}
