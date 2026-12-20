import type { IssueStatus } from '@takt/contracts';
import {
  Circle,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleEllipsis,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/shared/lib/utils';

const ICONS: Record<IssueStatus, { icon: LucideIcon; className: string }> = {
  backlog: { icon: CircleDashed, className: 'text-muted-foreground' },
  todo: { icon: Circle, className: 'text-foreground' },
  in_progress: { icon: CircleDot, className: 'text-primary' },
  review: { icon: CircleEllipsis, className: 'text-warning-text' },
  done: { icon: CircleCheck, className: 'text-success-text' },
};

/** The icon of an issue status, colored by the status token. It is decorative: the status name stands next to it. */
export function IssueStatusIcon({
  status,
  className,
}: {
  status: IssueStatus;
  className?: string;
}) {
  const { icon: Icon, className: color } = ICONS[status];
  return <Icon aria-hidden className={cn('size-4 shrink-0', color, className)} />;
}
