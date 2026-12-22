import type { Sprint } from '@takt/contracts';
import { SprintDaysLeftText } from '@/entities/sprint';

interface SprintBoardHeaderProps {
  sprint: Sprint;
  /** The time zone of the organization: it decides which day is today. */
  timeZone: string;
}

/** The head of the board: the name and the goal of the sprint and the days that are left. */
export function SprintBoardHeader({ sprint, timeZone }: SprintBoardHeaderProps) {
  return (
    <header className="flex flex-col gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-display text-xl leading-tight font-bold">{sprint.name}</h2>
        <p className="text-sm text-muted-foreground">
          <SprintDaysLeftText endDate={sprint.endDate} timeZone={timeZone} />
        </p>
      </div>
      {sprint.goal && <p className="text-muted-foreground">{sprint.goal}</p>}
    </header>
  );
}
