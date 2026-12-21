import type { IssuePriority } from '@takt/contracts';
import { ChevronDown, ChevronUp, ChevronsUp, Equal, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/utils';

const ICONS: Record<IssuePriority, { icon: LucideIcon; className: string }> = {
  urgent: { icon: ChevronsUp, className: 'text-destructive' },
  high: { icon: ChevronUp, className: 'text-destructive' },
  medium: { icon: Equal, className: 'text-muted-foreground' },
  low: { icon: ChevronDown, className: 'text-muted-foreground' },
};

/** The icon of a priority. Its accessible name is «Приоритет: Высокий». */
export function IssuePriorityIcon({
  priority,
  className,
}: {
  priority: IssuePriority;
  className?: string;
}) {
  const { t } = useTranslation('issue');
  const { icon: Icon, className: color } = ICONS[priority];
  return (
    <Icon
      role="img"
      aria-label={t('priorityLabel', { priority: t(`priority.${priority}`) })}
      className={cn('size-4 shrink-0', color, className)}
    />
  );
}
