import type { SprintPulseResponse } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { PulseZoneLabel } from './pulse-zone-label';

/** The score of the Pulse and the name of its zone. */
export function PulseScore({ pulse }: { pulse: SprintPulseResponse }) {
  const { t } = useTranslation('pulse');
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p className="flex items-baseline gap-2">
        <span className="font-display text-3xl leading-none font-bold tabular-nums">
          {pulse.score}
        </span>{' '}
        <span className="text-muted-foreground">{t('outOf')}</span>
      </p>
      <PulseZoneLabel zone={pulse.zone} />
    </div>
  );
}
