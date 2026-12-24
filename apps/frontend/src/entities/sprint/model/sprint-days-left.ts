export type SprintDaysLeft =
  | { kind: 'left'; days: number }
  | { kind: 'lastDay' }
  | { kind: 'overdue'; days: number };

const DAY_MS = 86_400_000;

/**
 * Counts the calendar days from today to the end date of a sprint. Today is the date in the time
 * zone of the organization. The difference is taken between two UTC midnights, so a daylight
 * saving change does not shift the count.
 * @param endDate The last day of the sprint as `YYYY-MM-DD`.
 */
export function sprintDaysLeft(endDate: string, now: Date, timeZone: string): SprintDaysLeft {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);
  const days = Math.round((Date.parse(endDate) - Date.parse(today)) / DAY_MS);
  if (days > 0) return { kind: 'left', days };
  if (days === 0) return { kind: 'lastDay' };
  return { kind: 'overdue', days: -days };
}
