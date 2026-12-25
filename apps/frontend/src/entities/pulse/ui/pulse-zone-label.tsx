import type { PulseZone } from '@takt/contracts';
import { HeartCrack, HeartPulse, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';

// Each zone has its own icon and color, so that the color is never the only sign.
const ZONES: Record<PulseZone, { icon: LucideIcon; color: string }> = {
  steady: { icon: HeartPulse, color: 'text-success-text' },
  skip: { icon: TriangleAlert, color: 'text-warning-text' },
  arrhythmia: { icon: HeartCrack, color: 'text-destructive' },
};

/** The icon and the name of a zone of the Pulse. */
export function PulseZoneLabel({ zone }: { zone: PulseZone }) {
  const { t } = useTranslation('pulse');
  const { icon: Icon, color } = ZONES[zone];
  return (
    <p className={cn('flex items-center gap-2 font-medium', color)}>
      <Icon aria-hidden="true" className="size-5 shrink-0" />
      {t(`zone.${zone}`)}
    </p>
  );
}
