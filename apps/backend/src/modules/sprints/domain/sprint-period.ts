import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { SprintEndsBeforeStartError } from './sprints.errors.js';

/** First and last day of a sprint. Both days belong to the sprint. */
export class SprintPeriod {
  /** @throws SprintEndsBeforeStartError when the end is before the start */
  constructor(
    readonly start: CalendarDate,
    readonly end: CalendarDate,
  ) {
    if (end.isBefore(start)) {
      throw new SprintEndsBeforeStartError('The sprint cannot end before it starts');
    }
  }

  /** The default period: the day after the latest end, but never before today; the last day belongs to the sprint. */
  static following(
    latestEnd: CalendarDate | null,
    today: CalendarDate,
    lengthDays: number,
  ): SprintPeriod {
    const afterLatest = latestEnd?.addDays(1) ?? today;
    const start = afterLatest.isBefore(today) ? today : afterLatest;
    return new SprintPeriod(start, start.addDays(lengthDays - 1));
  }
}
