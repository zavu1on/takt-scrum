import type { PulseZone } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';
import { ZONE_COLORS, ZONE_ICONS } from '../model/zone-styles';

/** The icon and the name of a zone of the Pulse. */
export function PulseZoneLabel({ zone }: { zone: PulseZone }) {
  const { t } = useTranslation('pulse');
  const Icon = ZONE_ICONS[zone];
  return (
    <p className={cn('flex items-center gap-2 font-medium', ZONE_COLORS[zone])}>
      <Icon aria-hidden="true" className="size-5 shrink-0" />
      {t(`zone.${zone}`)}
    </p>
  );
}
