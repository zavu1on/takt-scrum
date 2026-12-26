import type { SprintPulseResponse } from '@takt/contracts';
import { Heart } from 'lucide-react';
import { cn } from '@/shared/lib/utils';
import { beatMotion } from '../model/zone-motion';
import { ZONE_COLORS } from '../model/zone-styles';

/** The heart of the zone next to the score. */
export function PulseHeart({
  pulse,
  className,
}: {
  pulse: Pick<SprintPulseResponse, 'score' | 'zone'>;
  className?: string;
}) {
  return (
    <span
      // A new score makes a new element, so the heart beats again.
      key={pulse.score}
      data-slot="pulse-heart"
      aria-hidden="true"
      className={cn('pulse-beat inline-flex shrink-0', ZONE_COLORS[pulse.zone], className)}
      style={beatMotion(pulse.zone)}
    >
      <Heart className="size-full fill-current" />
    </span>
  );
}
