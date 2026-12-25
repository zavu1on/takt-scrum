import type { PulseZone, SprintPulseResponse } from '@takt/contracts';
import { HeartCrack, HeartPulse, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';

// Each zone has its own icon and color, so that the color is never the only sign.
const ZONES: Record<PulseZone, { icon: LucideIcon; color: string }> = {
  steady: { icon: HeartPulse, color: 'text-success-text' },
  skip: { icon: TriangleAlert, color: 'text-warning-text' },
  arrhythmia: { icon: HeartCrack, color: 'text-destructive' },
};

/** The score of the Pulse and the name of its zone. */
export function PulseScore({ pulse }: { pulse: SprintPulseResponse }) {
  const { t } = useTranslation('pulse');
  const { icon: Icon, color } = ZONES[pulse.zone];
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p className="flex items-baseline gap-2">
        <span className="font-display text-3xl leading-none font-bold tabular-nums">
          {pulse.score}
        </span>{' '}
        <span className="text-muted-foreground">{t('outOf')}</span>
      </p>
      <p className={cn('flex items-center gap-2 font-medium', color)}>
        <Icon aria-hidden="true" className="size-5 shrink-0" />
        {t(`zone.${pulse.zone}`)}
      </p>
    </div>
  );
}
