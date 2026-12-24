import type { IssueHistoryEntry } from '@takt/contracts';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '@/shared/lib/format-date';
import { describeHistoryChange } from '../model/describe-history-change';

interface HistoryEntryViewProps {
  entry: IssueHistoryEntry;
  /** The avatar of the author. The caller draws it, because entities do not import each other. */
  avatar?: ReactNode;
}

/** One entry of the history: the author, the time and the text of the change. */
export function HistoryEntryView({ entry, avatar }: HistoryEntryViewProps) {
  const { t, i18n } = useTranslation('issue');
  const { t: tBacklog } = useTranslation('backlog');
  const { actor } = entry;
  return (
    <article className="flex gap-3">
      {avatar}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <header className="flex flex-wrap items-center gap-x-2 text-sm">
          <span className="font-medium">{actor ? actor.name : t('deletedUser')}</span>
          {actor?.formerMember ? (
            <span className="text-muted-foreground">{t('history.formerMember')}</span>
          ) : null}
          <time dateTime={entry.createdAt} className="text-muted-foreground">
            {formatDateTime(entry.createdAt, i18n.language)}
          </time>
        </header>
        <p className="text-sm break-words">
          {entry.kind === 'created' && t('history.created')}
          {entry.kind === 'updated' && describeHistoryChange(entry.change, { t, tBacklog })}
          {entry.kind === 'blocked' && t('history.blocked', { reason: entry.blocker.reason })}
          {entry.kind === 'unblocked' && t('history.unblocked')}
          {entry.kind === 'sprintAdded' && t('history.sprintAdded', { sprint: entry.sprint.name })}
          {entry.kind === 'sprintRemoved' &&
            t('history.sprintRemoved', { sprint: entry.sprint.name })}
        </p>
        {entry.kind === 'blocked' && entry.blocker.blockingIssue && (
          <p className="text-sm break-words text-muted-foreground">
            {t('history.blockedBy', {
              key: entry.blocker.blockingIssue.key,
              title: entry.blocker.blockingIssue.title,
            })}
          </p>
        )}
      </div>
    </article>
  );
}
