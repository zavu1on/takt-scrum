import type { IssueAging, IssueAgingLevel } from '@takt/contracts';
import { ClockAlert, Hourglass, OctagonAlert, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/shared/ui/badge';

// The levels differ by the icon and the fill, not only by the color. Red belongs to the blocked mark.
const LEVELS: Record<IssueAgingLevel, { icon: LucideIcon; className: string }> = {
  low: { icon: Hourglass, className: 'border-warning bg-card text-warning-text' },
  medium: { icon: ClockAlert, className: 'border-transparent bg-warning-soft text-warning-text' },
  high: { icon: OctagonAlert, className: 'border-transparent bg-warning text-warning-foreground' },
};

/** Says how many working days an issue has stood without a change of its status. */
export function IssueAgingBadge({ aging }: { aging: IssueAging }) {
  const { t } = useTranslation('board');
  const { icon: Icon, className } = LEVELS[aging.level];
  return (
    <Badge variant="outline" className={className} title={t('aging.hint', { days: aging.days })}>
      <Icon aria-hidden="true" />
      {t('aging.label', { days: aging.days })}
    </Badge>
  );
}
