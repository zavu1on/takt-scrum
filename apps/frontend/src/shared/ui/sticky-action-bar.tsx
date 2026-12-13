import type { ComponentProps } from 'react';
import { cn } from '@/shared/lib/utils';

interface StickyActionBarProps extends ComponentProps<'div'> {
  open: boolean;
}

/** Bottom bar that is always in the DOM. When closed it is moved away and made `inert`. */
export function StickyActionBar({ open, className, children, ...props }: StickyActionBarProps) {
  return (
    <div
      data-state={open ? 'open' : 'closed'}
      inert={!open}
      className={cn(
        'fixed inset-x-0 bottom-0 z-40 border-t bg-card px-4 py-3 shadow-lg',
        'transition-[transform,opacity] duration-(--duration-panel) ease-(--ease-soft)',
        'data-[state=closed]:translate-y-full data-[state=closed]:opacity-0',
        'data-[state=open]:translate-y-0 data-[state=open]:opacity-100',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
