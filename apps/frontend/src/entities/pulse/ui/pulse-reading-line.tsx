import type { PulseReading } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';
import { ZONE_COLORS, ZONE_ICONS } from '../model/zone-styles';

interface PulseReadingLineProps {
  /** `null` when no score was stored for the sprint. */
  reading: PulseReading | null;
  className?: string;
}

/** The score and the zone of the Pulse in one still line. */
export function PulseReadingLine({ reading, className }: PulseReadingLineProps) {
  const { t } = useTranslation('pulse');
  if (!reading) {
    return <p className={cn('text-muted-foreground', className)}>{t('reading.none')}</p>;
  }
  const Icon = ZONE_ICONS[reading.zone];
  return (
    <p
      className={cn('flex items-center gap-1.5 font-medium', ZONE_COLORS[reading.zone], className)}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {t('reading.line', { score: reading.score, zone: t(`zone.${reading.zone}`) })}
    </p>
  );
}
