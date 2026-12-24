/**
 * Formats the dates of a sprint as a short range, like «4–17 янв.».
 * The dates are calendar days, not moments, so the format uses UTC and the day cannot shift.
 * @param startDate A day `YYYY-MM-DD`.
 * @param endDate A day `YYYY-MM-DD`.
 * @param locale The language of the interface.
 * @param options.withYear Adds the year, for lists that cover several years.
 */
export function formatSprintDates(
  startDate: string,
  endDate: string,
  locale: string,
  { withYear = false }: { withYear?: boolean } = {},
) {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: withYear ? 'numeric' : undefined,
    timeZone: 'UTC',
  }).formatRange(new Date(`${startDate}T00:00:00Z`), new Date(`${endDate}T00:00:00Z`));
}
