import type { SprintBurndownResponse } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { formatCalendarDay } from '@/shared/lib/format-date';

/**
 * The chart of the remaining work of a sprint by days, against the ideal line. The future days stay
 * empty. Screen readers get one image with a description, so everything inside it is hidden.
 */
export function SprintBurndownChart({ burndown }: { burndown: SprintBurndownResponse }) {
  const { t, i18n } = useTranslation('reports');
  const { sprint, unit, today, days, start, committed, scopeChanges } = burndown;
  const last = days.findLast((day) => day.remaining !== null);
  // A scale of 0 would divide by zero.
  const max = Math.max(committed, start.remaining, ...days.map((day) => day.remaining ?? 0)) || 1;
  // Each day takes one unit of width. A bigger value is higher.
  const toY = (value: number) => 100 - (value / max) * 100;
  const startIndex = days.findIndex((day) => day.date === start.date);
  // The start point stands on the left edge of its day, the point of a day on the right edge.
  const remaining = [
    { x: startIndex, y: toY(start.remaining) },
    ...days.flatMap((day, index) =>
      day.remaining === null ? [] : [{ x: index + 1, y: toY(day.remaining) }],
    ),
  ];
  const ideal = [
    { x: 0, y: toY(committed) },
    ...days.map((day, index) => ({ x: index + 1, y: toY(day.ideal) })),
  ];
  const changedDates = new Set(scopeChanges.map((change) => change.date));
  const numberFormat = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  // The description names SP after the number, and a number of issues needs its plural form.
  const amount = (value: number) => {
    // The plural form has to match the number as it is shown, so round before both.
    const count = Math.round(value * 10) / 10;
    const text = numberFormat.format(count);
    return unit === 'points' ? text : t('burndown.issueCount', { count, value: text });
  };
  const description = t(`burndown.description.${today === null ? 'completed' : 'today'}.${unit}`, {
    name: sprint.name,
    remaining: amount(last?.remaining ?? start.remaining),
    ideal: amount(last?.ideal ?? committed),
  });
  return (
    <div
      role="img"
      aria-label={description}
      className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-2 text-xs text-muted-foreground"
    >
      {/* The labels are centered on the top and the bottom line of the scale. */}
      <div aria-hidden="true" className="-my-2 flex flex-col items-end justify-between">
        <span>{max}</span>
        <span>{0}</span>
      </div>
      <div aria-hidden="true" className="relative h-48 sm:h-64">
        <svg
          viewBox={`0 0 ${days.length} 100`}
          preserveAspectRatio="none"
          className="size-full overflow-visible fill-none"
        >
          {days.map(
            (day, index) =>
              !day.working && (
                <rect
                  key={day.date}
                  data-slot="burndown-off-day"
                  x={index}
                  y={0}
                  width={1}
                  height={100}
                  className="fill-muted"
                />
              ),
          )}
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
          <polyline
            data-slot="burndown-ideal"
            points={toPoints(ideal)}
            className="stroke-muted-foreground stroke-2 [stroke-dasharray:4_4]"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            data-slot="burndown-remaining"
            points={toPoints(remaining)}
            className="stroke-primary stroke-2 [stroke-linejoin:round]"
            vectorEffect="non-scaling-stroke"
          />
          {/* A line of no length with round ends is a dot that stays round when stretched. */}
          {remaining.map(({ x, y }) => (
            <line
              key={x}
              data-slot="burndown-point"
              x1={x}
              x2={x}
              y1={y}
              y2={y}
              className="stroke-primary stroke-[6px] [stroke-linecap:round]"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {/* The diamonds lie over the chart, so that the stretched picture does not distort them. */}
        {days.map(
          (day, index) =>
            day.remaining !== null &&
            changedDates.has(day.date) && (
              <span
                key={day.date}
                data-slot="burndown-diamond"
                data-date={day.date}
                className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-foreground"
                style={{
                  left: `${((index + 1) / days.length) * 100}%`,
                  top: `${toY(day.remaining)}%`,
                }}
              />
            ),
        )}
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

function toPoints(points: { x: number; y: number }[]) {
  return points.map(({ x, y }) => `${x},${y}`).join(' ');
}
