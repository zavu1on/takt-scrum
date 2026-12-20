import type { IssueSummary } from '@takt/contracts';
import type { ComponentProps, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/shared/ui/badge';
import { cn } from '@/shared/lib/utils';
import { IssueTypeIcon } from './issue-type-icon';

interface BacklogIssueRowProps extends Omit<ComponentProps<'li'>, 'children'> {
  issue: IssueSummary;
  /** A control shown first in the row, like a drag handle. It is not part of the row's content. */
  handle?: ReactNode;
  /** Controls shown last in the row, like the row menu. */
  actions?: ReactNode;
}

/**
 * A row of the backlog list: type, key, title and estimate. The list owns the focus, so the row
 * passes `ref`, `tabIndex` and the handlers to the `li`.
 */
export function BacklogIssueRow({
  issue,
  handle,
  actions,
  className,
  ...rowProps
}: BacklogIssueRowProps) {
  const { t } = useTranslation('backlog');
  return (
    <li
      {...rowProps}
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-2 outline-none last:border-b-0 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
        className,
      )}
    >
      {handle}
      <span className="flex shrink-0 items-center gap-2">
        <IssueTypeIcon type={issue.type} />
        <span className="text-sm text-muted-foreground max-sm:sr-only">
          {t(`types.${issue.type}`)}
        </span>
      </span>{' '}
      <span className="shrink-0 text-sm font-medium text-muted-foreground">{issue.key}</span>{' '}
      <span className="min-w-0 flex-1 basis-40 break-words">{issue.title}</span>{' '}
      {issue.blocker && (
        <Badge
          variant="destructive"
          title={issue.blocker.reason}
          aria-label={t('blockedLabel', { reason: issue.blocker.reason })}
        >
          {t('blocked')}
        </Badge>
      )}{' '}
      {issue.storyPoints !== null && (
        <Badge variant="secondary" aria-label={t('points', { points: issue.storyPoints })}>
          {issue.storyPoints}
        </Badge>
      )}
      {actions}
    </li>
  );
}
