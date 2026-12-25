import type { PulseCardiogram as Cardiogram, PulseCardiogramDay } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { formatCalendarDay } from '@/shared/lib/format-date';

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

/** The chart of the score by the days of the sprint. The future days stay empty. */
export function PulseCardiogram({ cardiogram }: { cardiogram: Cardiogram }) {
  const { t, i18n } = useTranslation('pulse');
  const { today, days } = cardiogram;
  const runs = toRuns(days);
  // A dot takes at most 80% of its day, so that the dots of a long sprint do not overlap.
  const dotWidth = `min(0.5rem, ${80 / days.length}cqw)`;
  return (
    <div
      role="img"
      aria-label={t('cardiogram.description', {
        score: days.find((day) => day.date === today)?.score,
      })}
      className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-2 text-xs text-muted-foreground"
    >
      {/* The labels are centered on the top and the bottom line of the scale. */}
      <div aria-hidden="true" className="-my-2 flex flex-col items-end justify-between">
        <span>{100}</span>
        <span>{0}</span>
      </div>
      <div className="@container h-24">
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${days.length} 100`}
          preserveAspectRatio="none"
          className="size-full overflow-visible fill-none"
        >
          {[0, 100].map((y) => (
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
          {runs.map((run) =>
            run.length > 1 ? (
              <polyline
                key={run[0]!.x}
                data-slot="cardiogram-line"
                points={run.map(({ x, y }) => `${x},${y}`).join(' ')}
                className="stroke-pulse stroke-2 [stroke-linejoin:round]"
                vectorEffect="non-scaling-stroke"
              />
            ) : null,
          )}
          {/* A line of no length with round ends is a dot that stays round when stretched. */}
          {runs.flat().map(({ x, y }) => (
            <line
              key={x}
              data-slot="cardiogram-point"
              x1={x}
              x2={x}
              y1={y}
              y2={y}
              className="stroke-foreground [stroke-linecap:round]"
              style={{ strokeWidth: dotWidth }}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      </div>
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
