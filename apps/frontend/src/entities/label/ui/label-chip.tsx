import type { Label, LabelColor } from '@takt/contracts';
import { cn } from '@/shared/lib/utils';

// Full class names stay in the source so that Tailwind generates them.
const COLORS: Record<LabelColor, string> = {
  violet: 'bg-label-violet',
  green: 'bg-label-green',
  blue: 'bg-label-blue',
  amber: 'bg-label-amber',
  red: 'bg-label-red',
  teal: 'bg-label-teal',
  pink: 'bg-label-pink',
  slate: 'bg-label-slate',
};

/** A label as a colored chip with its name. */
export function LabelChip({
  label,
  className,
}: {
  label: Pick<Label, 'name' | 'color'>;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-block max-w-full truncate rounded-full px-2 py-0.5 text-xs font-medium text-foreground',
        COLORS[label.color],
        className,
      )}
    >
      {label.name}
    </span>
  );
}
