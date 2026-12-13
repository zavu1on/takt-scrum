import type { IssueSummary } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/shared/ui/badge';
import { IssueTypeIcon } from './issue-type-icon';

/** A row of the backlog list: type, key, title and estimate. It has no actions. */
export function BacklogIssueRow({ issue }: { issue: IssueSummary }) {
  const { t } = useTranslation('backlog');
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-2 last:border-b-0">
      <span className="flex shrink-0 items-center gap-2">
        <IssueTypeIcon type={issue.type} />
        <span className="text-sm text-muted-foreground max-sm:sr-only">
          {t(`types.${issue.type}`)}
        </span>
      </span>{' '}
      <span className="shrink-0 text-sm font-medium text-muted-foreground">{issue.key}</span>{' '}
      <span className="min-w-0 flex-1 basis-40 break-words">{issue.title}</span>{' '}
      {issue.storyPoints !== null && (
        <Badge variant="secondary" aria-label={t('points', { points: issue.storyPoints })}>
          {issue.storyPoints}
        </Badge>
      )}
    </li>
  );
}
