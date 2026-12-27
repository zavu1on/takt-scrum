import type { SprintScopeChange } from '@takt/contracts';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { formatDateTime } from '@/shared/lib/format-date';

type Translate = ReturnType<typeof useTranslation<['sprints', 'issue']>>['t'];

function changeText({ kind, pointsBefore, pointsAfter }: SprintScopeChange, t: Translate) {
  if (kind === 'estimate_changed') {
    return t('overview.scope.estimate', {
      before: pointsBefore ?? '\u2014',
      after: pointsAfter ?? '\u2014',
    });
  }
  const points = kind === 'added' ? pointsAfter : pointsBefore;
  if (points === null) return t(`overview.scope.${kind}Unestimated`);
  return t(`overview.scope.${kind}`, { points });
}

/** One entry of the scope log: the issue, what changed, who did it and when. */
export function ScopeChangeItem({ change }: { change: SprintScopeChange }) {
  const { t, i18n } = useTranslation(['sprints', 'issue']);
  const { issue, actor } = change;
  return (
    <li className="flex flex-col gap-1 py-3">
      <p className="flex gap-2">
        {issue.deleted ? (
          <span className="shrink-0 font-medium">{issue.key}</span>
        ) : (
          <Link
            // The card opens over the backlog, because the issue may have left the board.
            to={`../issues/${encodeURIComponent(issue.key)}`}
            className="shrink-0 rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {issue.key}
          </Link>
        )}
        <span className="min-w-0 break-words">{issue.title}</span>
      </p>
      <p className="text-sm">{changeText(change, t)}</p>
      <p className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
        <span>{actor ? actor.name : t('issue:deletedUser')}</span>
        <time dateTime={change.occurredAt}>{formatDateTime(change.occurredAt, i18n.language)}</time>
      </p>
    </li>
  );
}
