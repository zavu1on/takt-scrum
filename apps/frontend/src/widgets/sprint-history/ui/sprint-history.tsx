import type { SprintHistoryItem } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { PulseReadingLine } from '@/entities/pulse';
import { formatSprintDates, SprintCompletionLine } from '@/entities/sprint';

interface SprintHistoryProps {
  /** The completed sprints, in the order to show them. */
  items: SprintHistoryItem[];
  /** The id of the heading that names the list. */
  labelledBy: string;
}

/** The list of the completed sprints of a project. */
export function SprintHistory({ items, labelledBy }: SprintHistoryProps) {
  const { t, i18n } = useTranslation('sprints');
  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-1 rounded-lg border border-dashed p-6">
        <p className="font-display text-xl leading-tight font-bold">{t('history.empty.title')}</p>
        <p className="text-muted-foreground">{t('history.empty.description')}</p>
      </div>
    );
  }
  return (
    <ul aria-labelledby={labelledBy} className="flex flex-col gap-3">
      {items.map(({ sprint, completedPoints, finalPulse }) => (
        // Only the name is a link, so the rest of the row can be selected with the mouse.
        // The smaller top padding leaves room for the 44 px high link.
        <li key={sprint.id} className="flex flex-col gap-1 rounded-lg border px-4 pt-1.5 pb-4">
          <h4 className="-mb-1 font-display text-lg leading-tight font-bold wrap-anywhere">
            <Link
              to={`../sprints/${sprint.number}`}
              className="inline-flex min-h-11 max-w-full items-center rounded-sm py-2.5 underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {sprint.name}
            </Link>
          </h4>
          <p className="text-sm text-muted-foreground">
            {formatSprintDates(sprint.startDate, sprint.endDate, i18n.language, { withYear: true })}
          </p>
          {sprint.goal && <p className="wrap-anywhere">{sprint.goal}</p>}
          <SprintCompletionLine
            committed={sprint.committedPoints ?? 0}
            completed={completedPoints ?? 0}
            className="text-sm"
          />
          <PulseReadingLine reading={finalPulse} className="text-sm" />
        </li>
      ))}
    </ul>
  );
}
