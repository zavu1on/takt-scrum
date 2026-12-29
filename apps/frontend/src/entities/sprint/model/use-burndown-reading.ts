import type { SprintBurndownResponse } from '@takt/contracts';
import { useTranslation } from 'react-i18next';

/**
 * The last known remaining work of a burndown and the ideal at the end of the same day, ready to be
 * put into a text. The chart and the line above it share them, so they cannot differ.
 *
 * @returns `remaining` and `ideal`: a number for a burndown in SP, which the text follows with «SP»,
 *   and a number with the word «issue» otherwise.
 */
export function useBurndownReading({ unit, days, start, committed }: SprintBurndownResponse) {
  const { t, i18n } = useTranslation('reports');
  const last = days.findLast((day) => day.remaining !== null);
  const numberFormat = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  // The text names SP after the number, and a number of issues needs its plural form.
  const amount = (value: number) => {
    // The plural form has to match the number as it is shown, so round before both.
    const count = Math.round(value * 10) / 10;
    const text = numberFormat.format(count);
    return unit === 'points' ? text : t('burndown.issueCount', { count, value: text });
  };
  return {
    remaining: amount(last?.remaining ?? start.remaining),
    ideal: amount(last?.ideal ?? committed),
  };
}
