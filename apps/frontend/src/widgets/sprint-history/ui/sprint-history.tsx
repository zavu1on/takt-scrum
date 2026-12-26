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
        // The link of the name covers the whole row, so its accessible name stays short.
        <li
          key={sprint.id}
          className="relative flex flex-col gap-1 rounded-lg border p-4 transition-colors duration-(--duration-micro) hover:border-foreground/40"
        >
          <h3 className="font-display text-lg leading-tight font-bold wrap-anywhere">
            <Link
              to={`../sprints/${sprint.number}`}
              className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
            >
              {sprint.name}
            </Link>
          </h3>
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
