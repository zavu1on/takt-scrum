import type { IssueType } from '@takt/contracts';
import { Bookmark, Bug, SquareCheck, Zap, type LucideIcon } from 'lucide-react';
import { cn } from '@/shared/lib/utils';

const ICONS: Record<IssueType, { icon: LucideIcon; className: string }> = {
  epic: { icon: Zap, className: 'text-issue-epic' },
  story: { icon: Bookmark, className: 'text-issue-story' },
  task: { icon: SquareCheck, className: 'text-issue-task' },
  bug: { icon: Bug, className: 'text-issue-bug' },
};

/** The icon of an issue type, colored by the type token. It is decorative: the type name stands next to it. */
export function IssueTypeIcon({ type, className }: { type: IssueType; className?: string }) {
  const { icon: Icon, className: color } = ICONS[type];
  return <Icon aria-hidden className={cn('size-4 shrink-0', color, className)} />;
}
