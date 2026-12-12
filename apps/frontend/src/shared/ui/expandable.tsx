import type { ComponentProps } from 'react';
import { cn } from '@/shared/lib/utils';

interface ExpandableProps extends ComponentProps<'div'> {
  open: boolean;
}

/**
 * Height transition on CSS grid (0fr to 1fr). Collapsed content is `inert`, so it
 * cannot take focus and is hidden from assistive technology.
 */
export function Expandable({ open, className, children, ...props }: ExpandableProps) {
  return (
    <div
      data-state={open ? 'open' : 'closed'}
      className={cn(
        'grid transition-[grid-template-rows] duration-(--duration-panel) ease-(--ease-soft)',
        open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        className,
      )}
      {...props}
    >
      <div className="min-h-0 overflow-hidden" inert={!open}>
        {children}
      </div>
    </div>
  );
}
