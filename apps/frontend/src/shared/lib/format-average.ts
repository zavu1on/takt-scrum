/**
 * Formats a mean of confidence levels with exactly one decimal, so «4,0» differs from the level of
 * one person.
 * @param language Interface language, for example `ru`.
 */
export function formatAverage(value: number, language: string): string {
  return new Intl.NumberFormat(language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value);
}
