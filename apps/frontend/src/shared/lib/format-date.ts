/**
 * Formats a date for a table cell, for example «15 янв. 2030 г.».
 * @param value ISO date string.
 * @param language Interface language, for example `ru`.
 */
export function formatDate(value: string, language: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(new Date(value));
}
