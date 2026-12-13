import type { ComponentProps } from 'react';
import { cn } from '@/shared/lib/utils';

interface LogoProps extends Omit<ComponentProps<'span'>, 'children'> {
  /** `mark` shows only the four strokes, `full` adds the word. */
  variant?: 'mark' | 'full';
}

// Stroke heights out of 20 units. The third stroke is the Pulse accent.
const STROKES = [6, 10, 18, 8] as const;

/** Takt logo. The accessible name is "Takt" in both variants. */
export function Logo({ variant = 'full', className, ...props }: LogoProps) {
  return (
    <span role="img" aria-label="Takt" className={cn('inline-flex items-center gap-2', className)} {...props}>
      <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true" focusable="false">
        {STROKES.map((height, index) => (
          <rect
            key={height}
            x={index * 5 + 1}
            y={20 - height}
            width={3}
            height={height}
            rx={1.5}
            fill={index === 2 ? 'var(--pulse)' : 'currentColor'}
          />
        ))}
      </svg>
      {variant === 'full' && (
        <span aria-hidden="true" className="font-display text-lg leading-none font-bold">
          takt
        </span>
      )}
    </span>
  );
}
