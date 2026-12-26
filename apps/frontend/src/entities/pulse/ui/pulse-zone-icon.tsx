import type { PulseZone } from '@takt/contracts';
import { cn } from '@/shared/lib/utils';
import { ZONE_COLORS, ZONE_ICONS } from '../model/zone-styles';

/** The icon of a zone for a place where the text beside it names the zone. It does not move. */
export function PulseZoneIcon({ zone, className }: { zone: PulseZone; className?: string }) {
  const Icon = ZONE_ICONS[zone];
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center',
        ZONE_COLORS[zone],
        className,
      )}
    >
      <Icon className="size-5" />
    </span>
  );
}
