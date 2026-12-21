import type { BoardIssue } from '@takt/contracts';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { LabelChip } from '@/entities/label';
import { UserAvatar } from '@/entities/user';
import { cn } from '@/shared/lib/utils';
import { Badge } from '@/shared/ui/badge';
import { IssuePriorityIcon } from './issue-priority-icon';
import { IssueTypeIcon } from './issue-type-icon';

interface BoardIssueCardProps extends Omit<ComponentProps<'div'>, 'children'> {
  issue: BoardIssue;
}

/**
 * A card of the board: key, title, type, priority, estimate, assignee, labels and the blocked
 * mark. The board owns the focus, the clicks and the keys, so the card passes `ref`, `tabIndex`
 * and the handlers to the root.
 */
export function BoardIssueCard({ issue, className, ...cardProps }: BoardIssueCardProps) {
  const { t } = useTranslation('backlog');
  return (
    <div
      {...cardProps}
      className={cn(
        'flex min-h-18 flex-col gap-2 rounded-lg border bg-card p-3 text-card-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      <span className="break-words">{issue.title}</span>
      {issue.labels.length > 0 && (
        <span className="flex flex-wrap gap-1">
          {issue.labels.map((label) => (
            <LabelChip key={label.id} label={label} />
          ))}
        </span>
      )}
      <span className="flex flex-wrap items-center gap-2">
        <IssueTypeIcon type={issue.type} />
        <span className="text-sm font-medium text-muted-foreground">{issue.key}</span>
        <IssuePriorityIcon priority={issue.priority} />
        {issue.blocker && (
          <Badge variant="destructive" title={issue.blocker.reason}>
            {t('blocked')}
          </Badge>
        )}
        <span className="ml-auto flex items-center gap-2">
          {issue.storyPoints !== null && (
            <Badge variant="secondary" aria-label={t('points', { points: issue.storyPoints })}>
              {issue.storyPoints}
            </Badge>
          )}
          {issue.assignee && (
            <UserAvatar
              size="sm"
              user={{
                id: issue.assignee.userId,
                name: issue.assignee.name,
                avatarUrl: issue.assignee.avatarUrl,
              }}
            />
          )}
        </span>
      </span>
    </div>
  );
}
