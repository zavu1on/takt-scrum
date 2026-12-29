import type { SprintBurndownResponse } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { useBurndownReading } from '../model/use-burndown-reading';

/** The visible line with the remaining work and the ideal, for a place without the table by day. */
export function BurndownReadingLine({ burndown }: { burndown: SprintBurndownResponse }) {
  const { t } = useTranslation('reports');
  const reading = useBurndownReading(burndown);
  // The burndown itself says whether it is the one of a completed sprint: the status on the page
  // may be older than it.
  const moment = burndown.today === null ? 'completed' : 'today';
  return <p>{t(`burndown.reading.${moment}.${burndown.unit}`, reading)}</p>;
}
