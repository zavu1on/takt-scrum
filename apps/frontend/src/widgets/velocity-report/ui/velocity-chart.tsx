import type { VelocityReportSprint } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';

interface ColumnProps {
  slot: 'committed' | 'completed';
  value: number;
  max: number;
}

/** One column with its value above it. */
function Column({ slot, value, max }: ColumnProps) {
  return (
    <div
      data-slot={`velocity-${slot}`}
      className={cn(
        'relative w-1/2 max-w-9 rounded-t-[2px]',
        // A column of 0 has no height, so it has no border either: a border would draw a line.
        value > 0 && (slot === 'committed' ? 'border-2 border-muted-foreground' : 'bg-primary'),
      )}
      style={{ height: `${(value / max) * 100}%` }}
    >
      {/* Over the average line, so that the line does not cross out the value. */}
      <span className="absolute bottom-full left-1/2 z-20 mb-0.5 -translate-x-1/2 rounded-sm bg-background text-xs text-foreground tabular-nums">
        {value}
      </span>
    </div>
  );
}

interface VelocityChartProps {
  sprints: VelocityReportSprint[];
  /** Not rounded: the line stands on the exact value. */
  average: number;
  /** What screen readers get instead of the picture. */
  description: string;
}

/**
 * Pairs of committed and completed columns of each sprint with the line of the average. Screen
 * readers get one image with a description, so everything inside it is hidden.
 */
export function VelocityChart({ sprints, average, description }: VelocityChartProps) {
  const { t } = useTranslation('reports');
  // A scale of 0 would divide by zero.
  const max =
    Math.max(...sprints.flatMap((sprint) => [sprint.committedPoints, sprint.completedPoints])) || 1;
  return (
    <div
      role="img"
      aria-label={description}
      // The room on top is for the value above the highest column.
      className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-2 pt-5 text-xs text-muted-foreground"
    >
      {/* The labels are centered on the top and the bottom line of the scale. */}
      <div aria-hidden="true" className="-my-2 flex flex-col items-end justify-between">
        <span>{max}</span>
        <span>{0}</span>
      </div>
      <div aria-hidden="true" className="relative h-48 border-y sm:h-64">
        <div className="flex h-full">
          {sprints.map((sprint) => (
            <div
              key={sprint.number}
              data-slot="velocity-pair"
              className="flex h-full min-w-0 flex-1 items-end justify-center gap-0.5 px-0.5"
            >
              <Column slot="committed" value={sprint.committedPoints} max={max} />
              <Column slot="completed" value={sprint.completedPoints} max={max} />
            </div>
          ))}
        </div>
        <div
          data-slot="velocity-average"
          className="absolute inset-x-0 z-10 translate-y-1/2 border-t-2 border-dashed border-foreground"
          style={{ bottom: `${(average / max) * 100}%` }}
        />
      </div>
      <div aria-hidden="true" className="col-start-2 flex">
        {sprints.map((sprint) => (
          <span
            key={sprint.number}
            data-slot="velocity-number"
            className="min-w-0 flex-1 text-center whitespace-nowrap"
          >
            {t('velocity.number', { number: sprint.number })}
          </span>
        ))}
      </div>
    </div>
  );
}
