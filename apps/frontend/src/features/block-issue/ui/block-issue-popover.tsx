import type { IssueBlocker } from '@takt/contracts';
import { useState, type ReactNode } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';
import { BlockIssueForm } from './block-issue-form';

interface BlockIssuePopoverProps {
  organizationId: string;
  projectKey: string;
  /** The key of the card, like `TKT-1`. */
  issueKey: string;
  /** The current blocker when the popover edits it, `null` for a new one. */
  blocker: IssueBlocker | null;
  /** The trigger button: «Заблокировать» or «Изменить». */
  children: ReactNode;
  /** Which edge of the trigger the form lines up with. Use `end` for a trigger at the right edge. */
  align?: 'start' | 'end';
}

/** A trigger button that opens the block form in a popover. `Esc` closes the form, not the card. */
export function BlockIssuePopover({
  children,
  align = 'start',
  ...formProps
}: BlockIssuePopoverProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align={align} collisionPadding={8} className="w-80 max-w-[calc(100vw-2rem)]">
        <BlockIssueForm
          {...formProps}
          onSaved={() => setOpen(false)}
          onCancel={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}
