import type { PulseCardiogramDay } from '@takt/contracts';
import { render, screen } from '@testing-library/react';
import { PulseCardiogram } from './pulse-cardiogram';

/** A sprint of `length` working days with a score only on the days of these numbers. */
function sprintDays(length: number, scored: number[]): PulseCardiogramDay[] {
  return Array.from({ length }, (_, index) => ({
    date: new Date(Date.UTC(2027, 0, 4 + index)).toISOString().slice(0, 10),
    ...(scored.includes(index)
      ? { score: 79, zone: 'skip' as const }
      : { score: null, zone: null }),
  }));
}

/** The CSS sizes of the points, from the first day. */
function pointSizes(days: PulseCardiogramDay[]) {
  render(<PulseCardiogram days={days} currentDay={days.at(-1)!.date} description="Кардиограмма" />);
  return [...screen.getByRole('img').querySelectorAll('[data-slot="cardiogram-point"]')].map(
    (point) => (point as SVGElement).style.strokeWidth,
  );
}

describe('PulseCardiogram: the size of a point', () => {
  it('keeps a lonely point of a long sprint at 4 px or more', () => {
    expect(pointSizes(sprintDays(260, [100]))).toEqual(['max(4px, min(0.5rem, 0.307692cqw))']);
  });

  it('gives the points joined by a line the size that depends on the number of days', () => {
    const sizes = pointSizes(sprintDays(10, [0, 1, 2, 4, 5, 6]));
    expect(sizes).toEqual(Array(6).fill('min(0.5rem, 8cqw)'));
  });
});
