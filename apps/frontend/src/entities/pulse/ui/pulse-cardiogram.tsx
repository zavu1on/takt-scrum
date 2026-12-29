import type { PulseCardiogramDay } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { formatCalendarDay } from '@/shared/lib/format-date';
import { cn } from '@/shared/lib/utils';
import { sweepMotion } from '../model/zone-motion';

interface Point {
  x: number;
  y: number;
}

// Each day takes one unit of width and the point stands in its middle. A higher score is higher.
const toPoint = (score: number, index: number): Point => ({ x: index + 0.5, y: 100 - score });

/** The points of each run of days with a score. A day without one ends the run. */
function toRuns(days: PulseCardiogramDay[]): Point[][] {
  const runs: Point[][] = [[]];
  days.forEach(({ score }, index) => {
    if (score === null) runs.push([]);
    else runs.at(-1)!.push(toPoint(score, index));
  });
  return runs.filter((run) => run.length > 0);
}

const toPoints = (run: Point[]) => run.map(({ x, y }) => `${x},${y}`).join(' ');

type PulseCardiogramProps = {
  days: PulseCardiogramDay[];
  /** The day of the latest score: today, or the day the sprint was completed. */
  currentDay: string;
  /** Runs the light along the line. Only the Pulse of an active sprint is alive. */
  live?: boolean;
} & (
  | { variant: 'compact'; description?: never }
  /** `description` is the accessible name of the chart. */
  | { variant?: 'full'; description: string }
);

/**
 * The chart of the score by the days of the sprint. The days without a score stay empty.
 *
 * The `compact` variant has no scale and no dates. It is hidden from screen readers, so its owner
 * names the score.
 */
export function PulseCardiogram({
  days,
  currentDay,
  live = false,
  variant = 'full',
  description,
}: PulseCardiogramProps) {
  const { i18n } = useTranslation('pulse');
  const full = variant === 'full';
  const runs = toRuns(days);
  const lines = runs.filter((run) => run.length > 1);
  const current = days.find((day) => day.date === currentDay);
  // A dot takes at most 80% of its day, so that the dots of a long sprint do not overlap.
  const dotWidth = `min(${full ? '0.5rem' : '0.25rem'}, ${80 / days.length}cqw)`;
  // No line shows where a lonely dot is, so it has a smallest size.
  const lonelyDotWidth = `max(4px, ${dotWidth})`;
  const plot = (
    <div className={cn('@container relative', full ? 'h-24' : 'h-8 w-36')}>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${days.length} 100`}
        preserveAspectRatio="none"
        className="size-full overflow-visible fill-none"
      >
        {full &&
          [0, 100].map((y) => (
            <line
              key={y}
              x1={0}
              x2={days.length}
              y1={y}
              y2={y}
              className="stroke-border"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        {lines.map((run) => (
          <polyline
            key={run[0]!.x}
            data-slot="cardiogram-line"
            points={toPoints(run)}
            className="stroke-pulse stroke-2 [stroke-linejoin:round]"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {/* A line of no length with round ends is a dot that stays round when stretched. */}
        {runs.map((run) =>
          run.map(({ x, y }) => (
            <line
              key={x}
              data-slot="cardiogram-point"
              x1={x}
              x2={x}
              y1={y}
              y2={y}
              className="stroke-foreground [stroke-linecap:round]"
              style={{ strokeWidth: run.length === 1 ? lonelyDotWidth : dotWidth }}
              vectorEffect="non-scaling-stroke"
            />
          )),
        )}
      </svg>
      {/* A copy of the line over it. A moving mask shows a part of it at a time. */}
      {live && current?.zone && lines.length > 0 && (
        <div
          // A new score makes a new element, so the light runs again.
          key={current.score}
          data-slot="cardiogram-sweep"
          aria-hidden="true"
          // The room around the chart keeps the mask from cutting the line at its edges.
          className="pulse-sweep pointer-events-none absolute -inset-1 p-1"
          style={sweepMotion(current.zone)}
        >
          <svg
            viewBox={`0 0 ${days.length} 100`}
            preserveAspectRatio="none"
            className="size-full overflow-visible fill-none"
          >
            {lines.map((run) => (
              <polyline
                key={run[0]!.x}
                points={toPoints(run)}
                className="stroke-foreground stroke-[3px] [stroke-linecap:round] [stroke-linejoin:round]"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
        </div>
      )}
    </div>
  );
  if (!full) return <div aria-hidden="true">{plot}</div>;
  return (
    <div
      role="img"
      aria-label={description}
      className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-2 text-xs text-muted-foreground"
    >
      {/* The labels are centered on the top and the bottom line of the scale. */}
      <div aria-hidden="true" className="-my-2 flex flex-col items-end justify-between">
        <span>{100}</span>
        <span>{0}</span>
      </div>
      {plot}
      <div aria-hidden="true" className="col-start-2 flex justify-between gap-2">
        {[days[0]!, days.at(-1)!].map(({ date }, index) => (
          <time key={index} dateTime={date}>
            {formatCalendarDay(date, i18n.language)}
          </time>
        ))}
      </div>
    </div>
  );
}
