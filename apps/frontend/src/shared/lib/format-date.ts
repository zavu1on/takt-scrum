/**
 * Formats a date for a table cell, for example «15 янв. 2030 г.».
 * @param value ISO date string.
 * @param language Interface language, for example `ru`.
 */
export function formatDate(value: string, language: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(new Date(value));
}

/**
 * Formats a date with the time, for example «15 янв. 2030 г., 10:30».
 * @param value ISO date string.
 * @param language Interface language, for example `ru`.
 */
export function formatDateTime(value: string, language: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );
}

/**
 * Formats a calendar day without the year, for example «15 янв.».
 * @param date Calendar day as `YYYY-MM-DD`. The time zone of the browser does not move it.
 * @param language Interface language, for example `ru`.
 */
export function formatCalendarDay(date: string, language: string): string {
  return new Intl.DateTimeFormat(language, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}
