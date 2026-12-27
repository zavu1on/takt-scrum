import type { PulseZone } from '@takt/contracts';
import { HeartCrack, HeartPulse, TriangleAlert, type LucideIcon } from 'lucide-react';

/** The color of the text and the icons of each zone. */
export const ZONE_COLORS: Record<PulseZone, string> = {
  steady: 'text-success-text',
  skip: 'text-warning-text',
  arrhythmia: 'text-destructive',
};

/** Each zone has its own icon, so that the color is never the only sign. */
export const ZONE_ICONS: Record<PulseZone, LucideIcon> = {
  steady: HeartPulse,
  skip: TriangleAlert,
  arrhythmia: HeartCrack,
};
